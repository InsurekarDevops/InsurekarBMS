"use server";

import Decimal from "decimal.js";
import { and, asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import {
  employeeProfiles,
  expenseCategories,
  expenses,
  payrollRuns,
  profiles,
  salaryAdvances,
  salaryRevisions,
} from "@/db/schema";
import { assertAccountsOrAbove } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import { applyAdvanceDeduction } from "@/lib/services/payroll-and-travel.service";

import { todayInKarachi } from "@/lib/notifications";
const UpdateSalaryProfileSchema = z.object({
  profileId: z.string().uuid(),
  monthlySalary: z.string().default("0"),
  defaultAllowances: z.string().default("0"),
  defaultDeductions: z.string().default("0"),
  salaryTaxPercentage: z.string().default("0"),
  bankName: z.string().trim().max(120).optional().nullable(),
  accountTitle: z.string().trim().max(160).optional().nullable(),
  iban: z.string().trim().max(64).optional().nullable(),
  revisionReason: z.string().trim().max(300).optional().nullable(),
});

export async function updateEmployeeSalaryProfileAction(
  input: z.infer<typeof UpdateSalaryProfileSchema>,
) {
  return safeActionHandler(async () => {
    const session = await assertAccountsOrAbove();
    const parsed = UpdateSalaryProfileSchema.parse(input);

    const existing = await db.query.profiles.findFirst({
      where: eq(profiles.id, parsed.profileId),
    });
    if (!existing) throw new Error("Not found: Employee profile not found.");

    const prevSalary = new Decimal(existing.monthlySalary ?? "0");
    const newSalary = new Decimal(parsed.monthlySalary || "0");

    await db
      .update(profiles)
      .set({
        monthlySalary: newSalary.toFixed(2),
        defaultAllowances: new Decimal(parsed.defaultAllowances || "0").toFixed(2),
        defaultDeductions: new Decimal(parsed.defaultDeductions || "0").toFixed(2),
        salaryTaxPercentage: new Decimal(parsed.salaryTaxPercentage || "0").toFixed(4),
        bankName: parsed.bankName || null,
        accountTitle: parsed.accountTitle || null,
        iban: parsed.iban || null,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, parsed.profileId));

    // Keep HRMS employee_profiles.base_salary in sync with profiles.monthly_salary
    const empProfile = await db.query.employeeProfiles.findFirst({
      where: eq(employeeProfiles.profileId, parsed.profileId),
      columns: { id: true },
    });
    if (empProfile) {
      await db
        .update(employeeProfiles)
        .set({ baseSalary: newSalary.toFixed(2), updatedAt: new Date() })
        .where(eq(employeeProfiles.id, empProfile.id));
    } else {
      await db.insert(employeeProfiles).values({
        profileId: parsed.profileId,
        baseSalary: newSalary.toFixed(2),
      });
    }

    if (!prevSalary.equals(newSalary)) {
      await db.insert(salaryRevisions).values({
        profileId: parsed.profileId,
        previousSalary: prevSalary.toFixed(2),
        newSalary: newSalary.toFixed(2),
        effectiveDate: todayInKarachi(),
        reason: parsed.revisionReason || "Salary updated",
        changedBy: session.profileId,
      });
    }

    revalidatePath("/hrms/payroll");
    return { updated: true };
  });
}

export async function generateMonthlyPayrollAction(input: {
  periodYear: number;
  periodMonth: number;
}) {
  return safeActionHandler(async () => {
    await assertAccountsOrAbove();
    const { periodYear, periodMonth } = z
      .object({
        periodYear: z.number().int().min(2020).max(2100),
        periodMonth: z.number().int().min(1).max(12),
      })
      .parse(input);

    const activeStaff = await db
      .select()
      .from(profiles)
      .where(eq(profiles.isLocked, false))
      .orderBy(asc(profiles.fullName));

    const existingRuns = await db
      .select({ profileId: payrollRuns.profileId })
      .from(payrollRuns)
      .where(and(eq(payrollRuns.periodYear, periodYear), eq(payrollRuns.periodMonth, periodMonth)));
    const existingSet = new Set(existingRuns.map((r) => r.profileId));

    const activeAdvances = await db
      .select()
      .from(salaryAdvances)
      .where(eq(salaryAdvances.status, "active"));
    const advanceMap = new Map<string, Decimal>();
    for (const adv of activeAdvances) {
      const rem = new Decimal(adv.remainingBalance || "0");
      const ded = Decimal.min(rem, new Decimal(adv.monthlyDeduction || "0"));
      if (ded.gt(0)) {
        advanceMap.set(adv.profileId, (advanceMap.get(adv.profileId) ?? new Decimal(0)).plus(ded));
      }
    }

    let createdCount = 0;
    for (const emp of activeStaff) {
      if (existingSet.has(emp.id)) continue;
      const gross = new Decimal(emp.monthlySalary ?? "0");
      if (gross.lte(0)) continue;

      const allowances = new Decimal(emp.defaultAllowances ?? "0");
      const deductions = new Decimal(emp.defaultDeductions ?? "0");
      const taxPct = new Decimal(emp.salaryTaxPercentage ?? "0");
      const taxAmount = gross.mul(taxPct).div(100);
      const advanceDeduction = advanceMap.get(emp.id) ?? new Decimal(0);

      const net = gross.plus(allowances).minus(taxAmount).minus(deductions).minus(advanceDeduction);

      await db.insert(payrollRuns).values({
        profileId: emp.id,
        periodYear,
        periodMonth,
        grossSalary: gross.toFixed(2),
        allowances: allowances.toFixed(2),
        bonuses: "0.00",
        commissionAmount: "0.00",
        reimbursementAmount: "0.00",
        taxAmount: taxAmount.toFixed(2),
        deductions: deductions.toFixed(2),
        advanceDeduction: advanceDeduction.toFixed(2),
        netSalary: Decimal.max(net, 0).toFixed(2),
        status: "draft",
      });
      createdCount++;
    }

    revalidatePath("/hrms/payroll");
    return { createdCount };
  });
}

const UpdatePayrollRunSchema = z.object({
  runId: z.string().uuid(),
  grossSalary: z.string().default("0"),
  allowances: z.string().default("0"),
  bonuses: z.string().default("0"),
  commissionAmount: z.string().default("0"),
  reimbursementAmount: z.string().default("0"),
  taxAmount: z.string().default("0"),
  deductions: z.string().default("0"),
  advanceDeduction: z.string().default("0"),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function updatePayrollRunAction(input: z.infer<typeof UpdatePayrollRunSchema>) {
  return safeActionHandler(async () => {
    await assertAccountsOrAbove();
    const parsed = UpdatePayrollRunSchema.parse(input);

    const gross = new Decimal(parsed.grossSalary || "0");
    const allowances = new Decimal(parsed.allowances || "0");
    const bonuses = new Decimal(parsed.bonuses || "0");
    const commission = new Decimal(parsed.commissionAmount || "0");
    const reimbursement = new Decimal(parsed.reimbursementAmount || "0");
    const tax = new Decimal(parsed.taxAmount || "0");
    const deductions = new Decimal(parsed.deductions || "0");
    const advance = new Decimal(parsed.advanceDeduction || "0");

    const net = gross
      .plus(allowances)
      .plus(bonuses)
      .plus(commission)
      .plus(reimbursement)
      .minus(tax)
      .minus(deductions)
      .minus(advance);

    await db
      .update(payrollRuns)
      .set({
        grossSalary: gross.toFixed(2),
        allowances: allowances.toFixed(2),
        bonuses: bonuses.toFixed(2),
        commissionAmount: commission.toFixed(2),
        reimbursementAmount: reimbursement.toFixed(2),
        taxAmount: tax.toFixed(2),
        deductions: deductions.toFixed(2),
        advanceDeduction: advance.toFixed(2),
        netSalary: Decimal.max(net, 0).toFixed(2),
        notes: parsed.notes || null,
      })
      .where(eq(payrollRuns.id, parsed.runId));

    revalidatePath("/hrms/payroll");
    return { updated: true };
  });
}

export async function approvePayrollRunAction(input: { runId: string }) {
  return safeActionHandler(async () => {
    const session = await assertAccountsOrAbove();
    await db
      .update(payrollRuns)
      .set({
        status: "approved",
        approvedBy: session.profileId,
        approvedAt: new Date(),
      })
      .where(eq(payrollRuns.id, input.runId));

    revalidatePath("/hrms/payroll");
    return { approved: true };
  });
}

export async function markPayrollPaidAction(input: {
  runId: string;
  paymentMode: string;
  transactionReference?: string | null;
}) {
  return safeActionHandler(async () => {
    const session = await assertAccountsOrAbove();
    const run = await db.query.payrollRuns.findFirst({
      where: eq(payrollRuns.id, input.runId),
    });
    if (!run) throw new Error("Not found: Payroll run not found.");

    const now = new Date();
    const today = todayInKarachi(now);
    await db
      .update(payrollRuns)
      .set({
        status: "paid",
        paymentMode: input.paymentMode || "IBFT",
        transactionReference: input.transactionReference || null,
        paidAt: now,
      })
      .where(eq(payrollRuns.id, input.runId));

    // Decrement active salary_advances FIFO and mark settled when balance hits 0
    let remainingToDeduct = new Decimal(run.advanceDeduction || "0");
    if (remainingToDeduct.gt(0)) {
      const empAdvances = await db
        .select()
        .from(salaryAdvances)
        .where(
          and(eq(salaryAdvances.profileId, run.profileId), eq(salaryAdvances.status, "active")),
        );
      for (const adv of empAdvances) {
        if (remainingToDeduct.lte(0)) break;
        const applied = applyAdvanceDeduction(adv.remainingBalance, remainingToDeduct.toFixed(2));
        await db
          .update(salaryAdvances)
          .set({
            remainingBalance: applied.newBalance,
            status: applied.status,
          })
          .where(eq(salaryAdvances.id, adv.id));
        remainingToDeduct = remainingToDeduct.minus(new Decimal(applied.deducted));
      }
    }

    const expenseCode = `SAL-${run.periodYear}${String(run.periodMonth).padStart(2, "0")}-${run.id.slice(0, 6).toUpperCase()}`;
    const existingExpense = await db.query.expenses.findFirst({
      where: eq(expenses.expenseCode, expenseCode),
      columns: { id: true },
    });

    if (!existingExpense && new Decimal(run.netSalary ?? "0").gt(0)) {
      const category = await db.query.expenseCategories.findFirst({
        where: eq(expenseCategories.slug, "hr-salaries"),
        columns: { id: true },
      });

      // Accounts integration: post paid salary to expenses with payment_date so
      // tg_expense_to_payable creates a paid payable, not a pending one.
      await db.insert(expenses).values({
        expenseCode,
        categoryId: category?.id ?? null,
        amount: run.netSalary,
        taxAmount: "0.00",
        vendor: "Payroll",
        paymentMethod: input.paymentMode || "IBFT",
        paymentDate: today,
        expenseDate: today,
        approvalStatus: "paid",
        approvedBy: session.profileId,
        createdBy: session.profileId,
        remarks: `Salary ${run.periodYear}-${String(run.periodMonth).padStart(2, "0")} (${input.paymentMode || "IBFT"}${input.transactionReference ? ` · Ref: ${input.transactionReference}` : ""})`,
      });
    }

    revalidatePath("/hrms/payroll");
    revalidatePath("/operations/expenses");
    return { paid: true };
  });
}

const AddAdvanceSchema = z.object({
  profileId: z.string().uuid(),
  amount: z.string(),
  monthlyDeduction: z.string(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export async function addSalaryAdvanceAction(input: z.infer<typeof AddAdvanceSchema>) {
  return safeActionHandler(async () => {
    const session = await assertAccountsOrAbove();
    const parsed = AddAdvanceSchema.parse(input);
    const amt = new Decimal(parsed.amount || "0");
    const monthly = new Decimal(parsed.monthlyDeduction || "0");
    if (amt.lte(0)) throw new Error("Validation: Advance amount must be greater than 0.");

    await db.insert(salaryAdvances).values({
      profileId: parsed.profileId,
      amount: amt.toFixed(2),
      monthlyDeduction: monthly.toFixed(2),
      remainingBalance: amt.toFixed(2),
      status: "active",
      reason: parsed.reason || null,
      issuedDate: todayInKarachi(),
      createdBy: session.profileId,
    });

    revalidatePath("/hrms/payroll");
    return { created: true };
  });
}
