"use server";

import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { and, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  assetAssignments,
  assetRequests,
  assets,
  attendanceAbsenceMarks,
  attendanceCorrections,
  attendanceRecords,
  employeeDependents,
  employeeExpenseEvents,
  employeeExpenses,
  employeeLoansPerks,
  employeeProfiles,
  expenseCategories,
  expenses,
  hrmsPayrollRuns,
  payables,
  payslips,
  performanceReviews,
  profiles,
  queryLogMessages,
  queryLogs,
  querySlaSettings,
  referralLeads,
  referralPartners,
} from "@/db/schema";
import {
  assertAdmin,
  assertCanManageEmployee,
  assertManagementOrAdmin,
  assertPermission,
  requireSession,
} from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import {
  absentDayWeight,
  isAttendanceCorrectionStatus,
  resolveEffectiveAttendanceStatus,
} from "@/lib/services/attendance.service";
import {
  computeQueryDueAt,
  QUERY_DEPARTMENTS,
  QUERY_PRIORITIES,
  resolveQuerySlaHours,
  type QuerySlaIndex,
} from "@/lib/query-sla";
import { getQuerySlaHoursFor, getQuerySlaIndex } from "@/lib/services/query-sla.service";

import { todayInKarachi } from "@/lib/notifications";
const MoneySchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, "Validation: Enter a valid numeric amount")
  .default("0");

const PAYROLL_MONTHS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

async function recordExpenseEvent(input: {
  expenseId: string | null;
  profileId: string;
  actorId: string | null;
  action: string;
  details?: string | null;
}) {
  await db.insert(employeeExpenseEvents).values({
    expenseId: input.expenseId,
    profileId: input.profileId,
    actorId: input.actorId,
    action: input.action,
    details: input.details || null,
  });
}

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function payrollPeriodBounds(month: number, year: number) {
  const start = `${year}-${pad2(month)}-01`;
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const end = `${nextYear}-${pad2(nextMonth)}-01`;
  return { start, end };
}

/** Weekdays (Mon–Fri) in the selected month, used as the payroll day rate denominator. */
function countWorkingDays(month: number, year: number) {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let count = 0;
  for (let day = 1; day <= days; day += 1) {
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return count;
}

type OkrInput = { objective: string; keyResult: string; target?: number; actual?: number };

/**
 * Groups flattened OKR rows by objective and stores each key result with a
 * Decimal-computed progress percentage. Falls back to the legacy free-text
 * summary so older rows keep rendering.
 */
function buildOkrPayload(rows: OkrInput[] | undefined, summary: string | undefined) {
  const valid = (rows ?? []).filter(
    (row) => row.objective.trim().length > 0 && row.keyResult.trim().length > 0,
  );
  if (valid.length === 0) {
    return [{ summary: summary || "—" }];
  }

  const grouped = new Map<string, { objective: string; keyResults: unknown[] }>();
  for (const row of valid) {
    const objective = row.objective.trim();
    const target = new Decimal(row.target ?? 0);
    const actual = new Decimal(row.actual ?? 0);
    const progress = target.gt(0)
      ? Decimal.min(actual.div(target).mul(100), 100).toDecimalPlaces(2).toNumber()
      : 0;

    const bucket = grouped.get(objective) ?? { objective, keyResults: [] };
    bucket.keyResults.push({
      name: row.keyResult.trim(),
      target: target.toNumber(),
      actual: actual.toNumber(),
      progress,
    });
    grouped.set(objective, bucket);
  }

  return Array.from(grouped.values());
}

export async function createReferralPartnerAction(input: {
  name: string;
  phone?: string;
  email?: string;
  defaultCommissionType?: "fixed" | "percentage";
  defaultCommissionValue?: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = z
      .object({
        name: z.string().trim().min(1, "Validation: Partner name is required").max(160),
        phone: z.string().trim().max(40).optional(),
        email: z.string().trim().email().optional().or(z.literal("")),
        defaultCommissionType: z.enum(["fixed", "percentage"]).default("fixed"),
        defaultCommissionValue: MoneySchema,
        notes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    const duplicate = await db.query.referralPartners.findFirst({
      where: sql`lower(${referralPartners.name}) = ${parsed.name.toLowerCase()}`,
      columns: { id: true },
    });
    if (duplicate) {
      throw new Error("Validation: A referral partner with this name already exists.");
    }

    const [partner] = await db
      .insert(referralPartners)
      .values({
        name: parsed.name,
        phone: parsed.phone || null,
        email: parsed.email || null,
        defaultCommissionType: parsed.defaultCommissionType,
        defaultCommissionValue: parsed.defaultCommissionValue,
        notes: parsed.notes || null,
        createdBy: session.profileId,
      })
      .returning();

    // Link any leads uploaded under this name before the profile existed.
    await db.execute(
      sql`UPDATE public.referral_leads
          SET referral_partner_id = ${partner.id}, updated_at = now()
          WHERE referral_partner_id IS NULL
            AND lower(referral_partner_name) = ${parsed.name.toLowerCase()}`,
    );

    revalidatePath("/leads/referral");
    return partner;
  });
}

export async function allotReferralCommissionAction(input: {
  leadId: string;
  commissionAmount: string;
}) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = z
      .object({
        leadId: z.string().uuid("Validation: Invalid lead ID"),
        commissionAmount: MoneySchema,
      })
      .parse(input);

    const lead = await db.query.referralLeads.findFirst({
      where: eq(referralLeads.id, parsed.leadId),
      columns: { id: true, referralPartnerName: true },
    });
    if (!lead) {
      throw new Error("Not Found: Referral lead does not exist.");
    }

    const partner = await db.query.referralPartners.findFirst({
      where: sql`lower(${referralPartners.name}) = ${lead.referralPartnerName
        .trim()
        .toLowerCase()}`,
      columns: { id: true },
    });

    await db
      .update(referralLeads)
      .set({
        referralCommissionAmount: parsed.commissionAmount,
        ...(partner ? { referralPartnerId: partner.id } : {}),
        updatedAt: new Date(),
      })
      .where(eq(referralLeads.id, parsed.leadId));

    revalidatePath("/leads/referral");
    return { allotted: true };
  });
}

export async function upsertEmployeeProfileAction(input: {
  profileId: string;
  fullName?: string;
  phone?: string;
  designation?: string;
  employeeCode?: string;
  department?: string;
  station?: string;
  joiningDate?: string;
  cnicNumber?: string;
  cnicExpiryDate?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  bankName?: string;
  bankAccountTitle?: string;
  bankAccountNumber?: string;
  bankIban?: string;
  baseSalary?: string;
  medicalAllowance?: string;
  fuelAllowance?: string;
  foodAccommodationAllowance?: string;
  eobiDeduction?: string;
  taxDeduction?: string;
  pfDeduction?: string;
  lineManagerId?: string | null;
}) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = z
      .object({
        profileId: z.string().uuid(),
        fullName: z.string().trim().min(1).max(160).optional(),
        phone: z.string().trim().max(40).optional(),
        designation: z.string().trim().max(120).optional(),
        employeeCode: z.string().trim().max(60).optional(),
        department: z.string().trim().max(120).optional(),
        station: z.string().trim().max(120).optional(),
        joiningDate: z.string().optional(),
        cnicNumber: z.string().trim().max(30).optional(),
        cnicExpiryDate: z.string().optional(),
        emergencyContactName: z.string().trim().max(120).optional(),
        emergencyContactPhone: z.string().trim().max(40).optional(),
        bankName: z.string().trim().max(120).optional(),
        bankAccountTitle: z.string().trim().max(160).optional(),
        bankAccountNumber: z.string().trim().max(60).optional(),
        bankIban: z.string().trim().max(60).optional(),
        baseSalary: MoneySchema,
        medicalAllowance: MoneySchema.optional().default("0"),
        fuelAllowance: MoneySchema.optional().default("0"),
        foodAccommodationAllowance: MoneySchema.optional().default("0"),
        eobiDeduction: MoneySchema.optional().default("0"),
        taxDeduction: MoneySchema.optional().default("0"),
        pfDeduction: MoneySchema.optional().default("0"),
        lineManagerId: z.string().uuid().optional().nullable(),
      })
      .parse(input);

    // Sync user profile fields (name, phone, designation, department, CNIC, CNIC expiry) on profiles table too
    const profilePatch: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.fullName) profilePatch.fullName = parsed.fullName;
    if (parsed.phone !== undefined) profilePatch.phone = parsed.phone || null;
    if (parsed.designation !== undefined) profilePatch.designation = parsed.designation || null;
    if (parsed.department !== undefined) profilePatch.department = parsed.department || null;
    if (parsed.cnicNumber !== undefined) profilePatch.cnicNumber = parsed.cnicNumber || null;
    if (parsed.cnicExpiryDate !== undefined)
      profilePatch.cnicExpiryDate = parsed.cnicExpiryDate || null;
    if (parsed.joiningDate !== undefined) profilePatch.joiningDate = parsed.joiningDate || null;
    if (parsed.baseSalary !== undefined) {
      profilePatch.monthlySalary = new Decimal(parsed.baseSalary || "0").toFixed(2);
    }

    await db.update(profiles).set(profilePatch).where(eq(profiles.id, parsed.profileId));

    const existing = await db.query.employeeProfiles.findFirst({
      where: eq(employeeProfiles.profileId, parsed.profileId),
    });

    const values = {
      ...(parsed.employeeCode !== undefined ? { employeeCode: parsed.employeeCode || null } : {}),
      ...(parsed.department !== undefined ? { department: parsed.department || null } : {}),
      ...(parsed.station !== undefined ? { station: parsed.station || null } : {}),
      ...(parsed.joiningDate !== undefined ? { joiningDate: parsed.joiningDate || null } : {}),
      ...(parsed.cnicNumber !== undefined ? { cnicNumber: parsed.cnicNumber || null } : {}),
      ...(parsed.cnicExpiryDate !== undefined
        ? { cnicExpiryDate: parsed.cnicExpiryDate || null }
        : {}),
      ...(parsed.emergencyContactName !== undefined
        ? { emergencyContactName: parsed.emergencyContactName || null }
        : {}),
      ...(parsed.emergencyContactPhone !== undefined
        ? { emergencyContactPhone: parsed.emergencyContactPhone || null }
        : {}),
      ...(parsed.bankName !== undefined ? { bankName: parsed.bankName || null } : {}),
      ...(parsed.bankAccountTitle !== undefined
        ? { bankAccountTitle: parsed.bankAccountTitle || null }
        : {}),
      ...(parsed.bankAccountNumber !== undefined
        ? { bankAccountNumber: parsed.bankAccountNumber || null }
        : {}),
      ...(parsed.bankIban !== undefined ? { bankIban: parsed.bankIban || null } : {}),
      ...(parsed.baseSalary !== undefined ? { baseSalary: parsed.baseSalary } : {}),
      ...(parsed.medicalAllowance !== undefined
        ? { medicalAllowance: parsed.medicalAllowance }
        : {}),
      ...(parsed.fuelAllowance !== undefined ? { fuelAllowance: parsed.fuelAllowance } : {}),
      ...(parsed.foodAccommodationAllowance !== undefined
        ? { foodAccommodationAllowance: parsed.foodAccommodationAllowance }
        : {}),
      ...(parsed.eobiDeduction !== undefined ? { eobiDeduction: parsed.eobiDeduction } : {}),
      ...(parsed.taxDeduction !== undefined ? { taxDeduction: parsed.taxDeduction } : {}),
      ...(parsed.pfDeduction !== undefined ? { pfDeduction: parsed.pfDeduction } : {}),
      ...(parsed.lineManagerId !== undefined ? { lineManagerId: parsed.lineManagerId || null } : {}),
      updatedAt: new Date(),
    };

    if (existing) {
      await db.update(employeeProfiles).set(values).where(eq(employeeProfiles.id, existing.id));
    } else {
      await db.insert(employeeProfiles).values({
        profileId: parsed.profileId,
        employeeCode: parsed.employeeCode || null,
        department: parsed.department || null,
        station: parsed.station || null,
        joiningDate: parsed.joiningDate || null,
        cnicNumber: parsed.cnicNumber || null,
        cnicExpiryDate: parsed.cnicExpiryDate || null,
        emergencyContactName: parsed.emergencyContactName || null,
        emergencyContactPhone: parsed.emergencyContactPhone || null,
        bankName: parsed.bankName || null,
        bankAccountTitle: parsed.bankAccountTitle || null,
        bankAccountNumber: parsed.bankAccountNumber || null,
        bankIban: parsed.bankIban || null,
        baseSalary: parsed.baseSalary,
        medicalAllowance: parsed.medicalAllowance,
        fuelAllowance: parsed.fuelAllowance,
        foodAccommodationAllowance: parsed.foodAccommodationAllowance,
        eobiDeduction: parsed.eobiDeduction,
        taxDeduction: parsed.taxDeduction,
        pfDeduction: parsed.pfDeduction,
        lineManagerId: parsed.lineManagerId || null,
        updatedAt: new Date(),
      });
    }

    revalidatePath("/hrms");
    return { saved: true };
  });
}

export async function addEmployeeDependentAction(input: {
  profileId: string;
  fullName: string;
  relationship: string;
  cnicOrBform?: string;
  dateOfBirth?: string;
  isNominee?: boolean;
  nomineeSharePct?: string;
  phone?: string;
  emergencyPhone?: string;
  isEmergencyContact?: boolean;
}) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = z
      .object({
        profileId: z.string().uuid(),
        fullName: z.string().trim().min(1, "Validation: Name is required"),
        relationship: z.string().trim().min(1, "Validation: Relationship is required"),
        cnicOrBform: z.string().trim().max(30).optional(),
        dateOfBirth: z.string().optional(),
        isNominee: z.boolean().default(false),
        nomineeSharePct: MoneySchema,
        phone: z.string().trim().max(40).optional(),
        emergencyPhone: z.string().trim().max(40).optional(),
        isEmergencyContact: z.boolean().default(false),
      })
      .parse(input);

    await db.insert(employeeDependents).values({
      profileId: parsed.profileId,
      fullName: parsed.fullName,
      relationship: parsed.relationship,
      cnicNumber: parsed.cnicOrBform || null,
      dateOfBirth: parsed.dateOfBirth || null,
      isNominee: parsed.isNominee,
      nomineeSharePercentage: parsed.nomineeSharePct,
      phone: parsed.phone || null,
      emergencyPhone: parsed.emergencyPhone || null,
      isEmergencyContact: parsed.isEmergencyContact,
    });

    revalidatePath("/hrms");
    return { created: true };
  });
}

export async function submitExpenseAction(input: {
  targetProfileId?: string;
  expenseType: "advance" | "reimbursement";
  projectTag: string;
  expenseCategoryId?: string;
  amount: string;
  description?: string;
  billUrl?: string;
  billName?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        targetProfileId: z.string().uuid().optional(),
        expenseType: z.enum(["advance", "reimbursement"]),
        projectTag: z.string().trim().min(1, "Validation: Project tag is required").max(160),
        expenseCategoryId: z.string().uuid().optional(),
        amount: MoneySchema,
        description: z.string().trim().max(600).optional(),
        billUrl: z.string().trim().max(1000).optional(),
        billName: z.string().trim().max(240).optional(),
      })
      .parse(input);

    const canTagOthers = session.role === "admin" || session.role === "management";
    const ownerId =
      canTagOthers && parsed.targetProfileId ? parsed.targetProfileId : session.profileId;

    // Rule: Clear last advance before requesting a new one (applies to advance requests only).
    if (parsed.expenseType === "advance") {
      const openAdvances = await db
        .select({ id: employeeExpenses.id, status: employeeExpenses.status })
        .from(employeeExpenses)
        .where(
          and(
            eq(employeeExpenses.profileId, ownerId),
            eq(employeeExpenses.expenseType, "advance"),
          ),
        );
      const hasUnclearAdvance = openAdvances.some(
        (a) => a.status !== "accounts_settled" && a.status !== "rejected",
      );
      if (hasUnclearAdvance) {
        throw new Error(
          "Validation: You have an uncleared advance request. Please settle/clear your previous advance before requesting a new one.",
        );
      }
    }

    const [created] = await db
      .insert(employeeExpenses)
      .values({
        profileId: ownerId,
        expenseType: parsed.expenseType,
        projectTag: parsed.projectTag,
        expenseCategoryId: parsed.expenseCategoryId ?? null,
        amount: parsed.amount,
        description: parsed.description || null,
        billUrl: parsed.billUrl || null,
        billName: parsed.billName || null,
        status: "submitted",
      })
      .returning({ id: employeeExpenses.id });

    await recordExpenseEvent({
      expenseId: created?.id ?? null,
      profileId: ownerId,
      actorId: session.profileId,
      action: "submitted",
      details: `${parsed.expenseType} ${parsed.amount} PKR - ${parsed.projectTag}`,
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/expenses");
    return { created: true, id: created?.id ?? null };
  });
}

export async function updateExpenseAction(input: {
  expenseId: string;
  expenseType?: "advance" | "reimbursement";
  projectTag?: string;
  expenseCategoryId?: string | null;
  amount?: string;
  description?: string;
  billUrl?: string | null;
  billName?: string | null;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        expenseId: z.string().uuid(),
        expenseType: z.enum(["advance", "reimbursement"]).optional(),
        projectTag: z.string().trim().min(1).max(160).optional(),
        expenseCategoryId: z.string().uuid().nullable().optional(),
        amount: MoneySchema.optional(),
        description: z.string().trim().max(600).optional(),
        billUrl: z.string().trim().max(1000).nullable().optional(),
        billName: z.string().trim().max(240).nullable().optional(),
      })
      .parse(input);

    const existing = await db.query.employeeExpenses.findFirst({
      where: eq(employeeExpenses.id, parsed.expenseId),
    });
    if (!existing) {
      throw new Error("Not Found: Expense does not exist.");
    }
    const isAdminOrMgmt =
      session.role === "admin" || session.role === "management" || session.role === "accounts";
    if (!isAdminOrMgmt && existing.profileId !== session.profileId) {
      throw new Error("Forbidden: You can only edit your own expenses.");
    }
    if (!isAdminOrMgmt && existing.status !== "submitted") {
      throw new Error("Forbidden: Only submitted expenses can be edited before approval.");
    }
    if (existing.status === "accounts_settled") {
      throw new Error("Forbidden: Settled expenses cannot be edited.");
    }

    await db
      .update(employeeExpenses)
      .set({
        ...(parsed.expenseType !== undefined ? { expenseType: parsed.expenseType } : {}),
        ...(parsed.projectTag !== undefined ? { projectTag: parsed.projectTag } : {}),
        ...(parsed.expenseCategoryId !== undefined
          ? { expenseCategoryId: parsed.expenseCategoryId }
          : {}),
        ...(parsed.amount !== undefined ? { amount: parsed.amount } : {}),
        ...(parsed.description !== undefined ? { description: parsed.description || null } : {}),
        ...(parsed.billUrl !== undefined ? { billUrl: parsed.billUrl } : {}),
        ...(parsed.billName !== undefined ? { billName: parsed.billName } : {}),
        updatedAt: new Date(),
      })
      .where(eq(employeeExpenses.id, parsed.expenseId));

    await recordExpenseEvent({
      expenseId: parsed.expenseId,
      profileId: existing.profileId,
      actorId: session.profileId,
      action: "updated",
      details: [
        parsed.amount !== undefined ? `amount ${parsed.amount}` : null,
        parsed.projectTag !== undefined ? `tag ${parsed.projectTag}` : null,
        parsed.description !== undefined ? "description updated" : null,
      ]
        .filter(Boolean)
        .join(", ") || "expense details updated",
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/expenses");
    return { updated: true };
  });
}

export async function deleteExpenseAction(input: { expenseId: string }) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z.object({ expenseId: z.string().uuid() }).parse(input);

    const existing = await db.query.employeeExpenses.findFirst({
      where: eq(employeeExpenses.id, parsed.expenseId),
    });
    if (!existing) {
      throw new Error("Not Found: Expense does not exist.");
    }
    const isAdminOrMgmt =
      session.role === "admin" || session.role === "management" || session.role === "accounts";
    if (!isAdminOrMgmt && existing.profileId !== session.profileId) {
      throw new Error("Forbidden: You can only delete your own expenses.");
    }
    if (existing.status === "accounts_settled") {
      throw new Error("Forbidden: Settled expenses cannot be deleted.");
    }
    if (!isAdminOrMgmt && existing.status !== "submitted" && existing.status !== "rejected") {
      throw new Error("Forbidden: Approved expenses can only be deleted by Admin or Accounts.");
    }

    await recordExpenseEvent({
      expenseId: parsed.expenseId,
      profileId: existing.profileId,
      actorId: session.profileId,
      action: "deleted",
      details: `${existing.expenseType} ${existing.amount} PKR - ${existing.projectTag}`,
    });

    await db.delete(employeeExpenses).where(eq(employeeExpenses.id, parsed.expenseId));

    revalidatePath("/hrms");
    revalidatePath("/hrms/expenses");
    return { deleted: true };
  });
}

export async function advanceExpenseStatusAction(input: {
  expenseId: string;
  nextStatus: "line_manager_approved" | "admin_ops_approved" | "accounts_settled" | "rejected";
  adjustedAmount?: string;
  accountsNotes?: string;
  rejectionReason?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        expenseId: z.string().uuid(),
        nextStatus: z.enum([
          "line_manager_approved",
          "admin_ops_approved",
          "accounts_settled",
          "rejected",
        ]),
        adjustedAmount: MoneySchema.optional(),
        accountsNotes: z.string().trim().max(500).optional(),
        rejectionReason: z.string().trim().max(500).optional(),
      })
      .parse(input);

    const expense = await db.query.employeeExpenses.findFirst({
      where: eq(employeeExpenses.id, parsed.expenseId),
      columns: {
        profileId: true,
        status: true,
        amount: true,
        expenseType: true,
        description: true,
        projectTag: true,
        expenseCategoryId: true,
      },
    });
    if (!expense) {
      throw new Error("Not Found: Expense does not exist.");
    }
    if (session.role === "accounts") {
      if (
        parsed.nextStatus !== "accounts_settled" &&
        !(parsed.nextStatus === "rejected" && expense.status === "admin_ops_approved")
      ) {
        throw new Error(
          "Forbidden: Accounts can only settle (mark paid) or reject Admin/Management-approved expenses.",
        );
      }
    } else {
      await assertCanManageEmployee(expense.profileId);
    }
    if (expense.profileId === session.profileId && session.role !== "admin") {
      throw new Error("Forbidden: You cannot approve your own expense claim.");
    }

    // Approval order is fixed: DO (submitted) -> Team Lead (line_manager_approved)
    // -> Admin/Management (admin_ops_approved) -> Accounts Paid (accounts_settled).
    const allowedNextStatuses: Record<string, string[]> = {
      submitted: ["line_manager_approved", "rejected"],
      line_manager_approved: ["admin_ops_approved", "rejected"],
      admin_ops_approved: ["accounts_settled", "rejected"],
    };
    const allowedForCurrent = allowedNextStatuses[expense.status ?? "submitted"] ?? [];
    if (!allowedForCurrent.includes(parsed.nextStatus)) {
      throw new Error(
        `Validation: An expense with status "${expense.status}" cannot move to "${parsed.nextStatus}".`,
      );
    }

    if (
      parsed.nextStatus === "admin_ops_approved" &&
      session.role !== "admin" &&
      session.role !== "management"
    ) {
      throw new Error("Forbidden: Only Admin or Management can perform Admin/Management approval.");
    }
    if (
      parsed.nextStatus === "accounts_settled" &&
      session.role !== "admin" &&
      session.role !== "management" &&
      session.role !== "accounts"
    ) {
      throw new Error("Forbidden: Only Accounts, Management, or Admin can mark expenses paid.");
    }

    const patch: Record<string, unknown> = {
      status: parsed.nextStatus,
      updatedAt: new Date(),
    };
    if (parsed.nextStatus === "line_manager_approved") {
      patch.lineManagerApprovedBy = session.profileId;
      patch.lineManagerApprovedAt = new Date();
      patch.rejectionReason = null;
    } else if (parsed.nextStatus === "admin_ops_approved") {
      patch.adminOpsApprovedBy = session.profileId;
      patch.adminOpsApprovedAt = new Date();
      patch.rejectionReason = null;
    } else if (parsed.nextStatus === "accounts_settled") {
      patch.accountsSettledBy = session.profileId;
      patch.accountsSettledAt = new Date();
      patch.accountsNotes = parsed.accountsNotes || null;
      patch.rejectionReason = null;
      if (parsed.adjustedAmount && Number(parsed.adjustedAmount) > 0) {
        patch.amount = parsed.adjustedAmount;
      }
    } else if (parsed.nextStatus === "rejected") {
      patch.rejectionReason = parsed.rejectionReason || "No reason provided.";
    }

    // Status transition and ledger posting are one atomic unit: if the expense
    // or payable insert fails, the claim stays in its previous stage so Accounts
    // can retry instead of showing "accounts_settled" with no ledger entry.
    await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(employeeExpenses)
        .set(patch)
        .where(
          and(
            eq(employeeExpenses.id, parsed.expenseId),
            eq(employeeExpenses.status, expense.status),
          ),
        )
        .returning({ id: employeeExpenses.id });
      if (!claimed) {
        throw new Error(
          "Conflict: This expense was updated by someone else. Please refresh and try again.",
        );
      }

      await tx.insert(employeeExpenseEvents).values({
        expenseId: parsed.expenseId,
        profileId: expense.profileId,
        actorId: session.profileId,
        action: parsed.nextStatus === "rejected" ? "rejected" : "status_changed",
        details:
          parsed.nextStatus === "rejected"
            ? parsed.rejectionReason || "Rejected"
            : `Status moved to ${parsed.nextStatus}`,
      });

      if (parsed.nextStatus !== "accounts_settled") return;

      const finalAmount =
        parsed.adjustedAmount && Number(parsed.adjustedAmount) > 0
          ? new Decimal(parsed.adjustedAmount).toFixed(2)
          : new Decimal(expense.amount).toFixed(2);
      const today = todayInKarachi();

      // Accounts settlement posts the reimbursement to the expense ledger and a
      // matching payable, once per employee expense (unique employee_expense_id).
      const existing = await tx.query.expenses.findFirst({
        where: eq(expenses.employeeExpenseId, parsed.expenseId),
        columns: { id: true },
      });
      if (existing) return;

      const owner = await tx.query.profiles.findFirst({
        where: eq(profiles.id, expense.profileId),
        columns: { fullName: true, email: true },
      });

      const [ledger] = await tx
        .insert(expenses)
        .values({
          expenseCode: `EMP-${parsed.expenseId.slice(0, 8).toUpperCase()}`,
          categoryId: expense.expenseCategoryId ?? null,
          employeeExpenseId: parsed.expenseId,
          amount: finalAmount,
          vendor: owner?.fullName ?? owner?.email ?? "Employee",
          expenseDate: today,
          paymentDate: today,
          approvalStatus: "paid",
          approvedBy: session.profileId,
          createdBy: session.profileId,
          remarks: `Employee ${expense.expenseType}: ${expense.description ?? "expense claim"}`,
        })
        .returning({ id: expenses.id });

      // tg_expense_to_payable creates/updates the paid payable for this expense
      // (unique expense_id). Only enrich its payee profile here; inserting a
      // second payable would violate payables_expense_uq.
      if (ledger?.id) {
        await tx
          .update(payables)
          .set({ payeeProfileId: expense.profileId })
          .where(eq(payables.expenseId, ledger.id));
      }
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/expenses");
    revalidatePath("/accounts/expenses");
    revalidatePath("/accounts/payables");
    return { updated: true };
  });
}

export async function attachExpenseReceiptAction(input: {
  expenseId: string;
  receiptUrl: string;
  receiptName: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        expenseId: z.string().uuid(),
        receiptUrl: z.string().trim().min(1, "Validation: Receipt is required").max(500),
        receiptName: z.string().trim().min(1, "Validation: Receipt name is required").max(200),
      })
      .parse(input);

    const expense = await db.query.employeeExpenses.findFirst({
      where: eq(employeeExpenses.id, parsed.expenseId),
      columns: { profileId: true, status: true },
    });
    if (!expense) {
      throw new Error("Not Found: Expense does not exist.");
    }

    // Employees upload the bill with the claim; the settlement receipt is
    // attached by Accounts (or Admin/Management) during verification.
    if (session.role !== "admin" && session.role !== "management" && session.role !== "accounts") {
      throw new Error("Forbidden: Only Accounts, Admin or Management can attach a receipt.");
    }

    if (expense.status === "accounts_settled") {
      throw new Error("Forbidden: Settled expenses cannot be modified.");
    }

    if (!parsed.receiptUrl.startsWith(`expenses/${parsed.expenseId}/`)) {
      throw new Error("Validation: Receipt does not belong to this expense.");
    }

    await db
      .update(employeeExpenses)
      .set({
        receiptUrl: parsed.receiptUrl,
        receiptName: parsed.receiptName,
        updatedAt: new Date(),
      })
      .where(eq(employeeExpenses.id, parsed.expenseId));

    await recordExpenseEvent({
      expenseId: parsed.expenseId,
      profileId: expense.profileId,
      actorId: session.profileId,
      action: "receipt_attached",
      details: parsed.receiptName,
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/expenses");
    return { updated: true };
  });
}

export async function generatePayrollRunAction(input: {
  month: number;
  year: number;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await assertPermission("hrms.payroll", "edit");
    const parsed = z
      .object({
        month: z.number().int().min(1).max(12),
        year: z.number().int().min(2020).max(2100),
        notes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    if (!PAYROLL_MONTHS.has(parsed.month)) {
      throw new Error("Validation: Invalid payroll month.");
    }

    const existing = await db.query.hrmsPayrollRuns.findFirst({
      where: and(eq(hrmsPayrollRuns.month, parsed.month), eq(hrmsPayrollRuns.year, parsed.year)),
      columns: { id: true },
    });
    if (existing) {
      throw new Error("Validation: A payroll run already exists for this month.");
    }

    const { start, end } = payrollPeriodBounds(parsed.month, parsed.year);

    const staff = await db
      .select({
        profileId: employeeProfiles.profileId,
        baseSalary: employeeProfiles.baseSalary,
        medicalAllowance: employeeProfiles.medicalAllowance,
        fuelAllowance: employeeProfiles.fuelAllowance,
        foodAccommodationAllowance: employeeProfiles.foodAccommodationAllowance,
        eobiDeduction: employeeProfiles.eobiDeduction,
        taxDeduction: employeeProfiles.taxDeduction,
        pfDeduction: employeeProfiles.pfDeduction,
        exitDate: employeeProfiles.exitDate,
      })
      .from(employeeProfiles);

    // Employees who left before the period starts are excluded; an employee
    // leaving mid-month is still paid for the period and cleared manually.
    const activeStaff = staff.filter((row) => !row.exitDate || row.exitDate >= start);
    if (activeStaff.length === 0) {
      throw new Error("Validation: No employees are available for this payroll period.");
    }

    // Payroll reads the live append-only attendance ledger (one clock-in row per
    // employee per PKT business date), with the latest Admin/Management
    // correction (if any) overriding the default "present" effective status.
    const attendanceRows = await db
      .select({
        recordId: attendanceRecords.id,
        profileId: attendanceRecords.employeeId,
        attendanceDate: attendanceRecords.attendanceDate,
      })
      .from(attendanceRecords)
      .where(
        and(
          gte(attendanceRecords.attendanceDate, start),
          lt(attendanceRecords.attendanceDate, end),
        ),
      );

    const clockInDayKeys = new Set(
      attendanceRows.map(
        (row) => `${row.profileId}|${String(row.attendanceDate).slice(0, 10)}`,
      ),
    );

    const recordIds = attendanceRows.map((row) => row.recordId);
    const correctionRows =
      recordIds.length > 0
        ? await db
            .select({
              attendanceRecordId: attendanceCorrections.attendanceRecordId,
              newStatus: attendanceCorrections.newStatus,
              createdAt: attendanceCorrections.createdAt,
            })
            .from(attendanceCorrections)
            .where(inArray(attendanceCorrections.attendanceRecordId, recordIds))
        : [];

    const correctionsByRecord = new Map<
      string,
      { newStatus: string; createdAt: Date }[]
    >();
    for (const correction of correctionRows) {
      const list = correctionsByRecord.get(correction.attendanceRecordId) ?? [];
      list.push({ newStatus: correction.newStatus, createdAt: correction.createdAt });
      correctionsByRecord.set(correction.attendanceRecordId, list);
    }

    const absentDaysByProfile = new Map<string, Decimal>();
    for (const row of attendanceRows) {
      const effectiveStatus = resolveEffectiveAttendanceStatus(
        correctionsByRecord.get(row.recordId) ?? [],
      );
      const weight = absentDayWeight(effectiveStatus);
      if (weight === 0) continue;
      const current = absentDaysByProfile.get(row.profileId) ?? new Decimal(0);
      absentDaysByProfile.set(row.profileId, current.plus(weight));
    }

    // Admin/Management absence marks for days with no clock-in record. The
    // newest mark per employee + date wins; clock-in days always take
    // precedence over manual marks.
    const absenceMarkRows = await db
      .select({
        employeeId: attendanceAbsenceMarks.employeeId,
        attendanceDate: attendanceAbsenceMarks.attendanceDate,
        status: attendanceAbsenceMarks.status,
        createdAt: attendanceAbsenceMarks.createdAt,
      })
      .from(attendanceAbsenceMarks)
      .where(
        and(
          gte(attendanceAbsenceMarks.attendanceDate, start),
          lt(attendanceAbsenceMarks.attendanceDate, end),
        ),
      )
      .orderBy(desc(attendanceAbsenceMarks.createdAt), desc(attendanceAbsenceMarks.id));

    const latestAbsenceStatus = new Map<string, string>();
    for (const mark of absenceMarkRows) {
      const dayKey = `${mark.employeeId}|${String(mark.attendanceDate).slice(0, 10)}`;
      if (clockInDayKeys.has(dayKey)) continue;
      if (!latestAbsenceStatus.has(dayKey)) latestAbsenceStatus.set(dayKey, mark.status);
    }
    for (const [dayKey, status] of latestAbsenceStatus) {
      if (!isAttendanceCorrectionStatus(status)) continue;
      const weight = absentDayWeight(status);
      if (weight === 0) continue;
      const profileId = dayKey.split("|")[0] ?? "";
      const current = absentDaysByProfile.get(profileId) ?? new Decimal(0);
      absentDaysByProfile.set(profileId, current.plus(weight));
    }

    const loanRows = await db
      .select({
        profileId: employeeLoansPerks.profileId,
        monthlyDeduction: employeeLoansPerks.monthlyDeduction,
        remainingBalance: employeeLoansPerks.remainingBalance,
      })
      .from(employeeLoansPerks)
      .where(and(eq(employeeLoansPerks.entryType, "loan"), eq(employeeLoansPerks.isActive, true)));

    const loanDeductionByProfile = new Map<string, Decimal>();
    for (const loan of loanRows) {
      const remaining = new Decimal(loan.remainingBalance || 0);
      if (remaining.lte(0)) continue;
      const due = Decimal.min(new Decimal(loan.monthlyDeduction || 0), remaining);
      const current = loanDeductionByProfile.get(loan.profileId) ?? new Decimal(0);
      loanDeductionByProfile.set(loan.profileId, current.plus(due));
    }

    // Active perks (fuel, phone, vehicle, etc.) are paid monthly on top of the
    // base salary, so they flow into the payslip allowance column.
    const perkRows = await db
      .select({ profileId: employeeLoansPerks.profileId, amount: employeeLoansPerks.amount })
      .from(employeeLoansPerks)
      .where(and(eq(employeeLoansPerks.entryType, "perk"), eq(employeeLoansPerks.isActive, true)));

    const allowanceByProfile = new Map<string, Decimal>();
    for (const perk of perkRows) {
      const current = allowanceByProfile.get(perk.profileId) ?? new Decimal(0);
      allowanceByProfile.set(perk.profileId, current.plus(new Decimal(perk.amount || 0)));
    }

    const workingDays = countWorkingDays(parsed.month, parsed.year);
    const values = activeStaff.map((employee) => {
      const base = new Decimal(employee.baseSalary || 0);
      const perDayRate = workingDays > 0 ? base.div(workingDays) : new Decimal(0);
      const absentDays = absentDaysByProfile.get(employee.profileId) ?? new Decimal(0);
      const absentDeduction = perDayRate.mul(absentDays);
      const loanDeduction = loanDeductionByProfile.get(employee.profileId) ?? new Decimal(0);
      const perkAllowances = allowanceByProfile.get(employee.profileId) ?? new Decimal(0);
      const medicalAllowance = new Decimal(employee.medicalAllowance || 0);
      const fuelAllowance = new Decimal(employee.fuelAllowance || 0);
      const foodAllowance = new Decimal(employee.foodAccommodationAllowance || 0);
      const eobiDeduction = new Decimal(employee.eobiDeduction || 0);
      const taxDeduction = new Decimal(employee.taxDeduction || 0);
      const pfDeduction = new Decimal(employee.pfDeduction || 0);
      const allowances = medicalAllowance
        .plus(fuelAllowance)
        .plus(foodAllowance)
        .plus(perkAllowances);
      const grossPay = base.plus(allowances);
      const netPay = grossPay
        .minus(absentDeduction)
        .minus(loanDeduction)
        .minus(eobiDeduction)
        .minus(taxDeduction)
        .minus(pfDeduction);

      return {
        profileId: employee.profileId,
        baseSalary: base.toFixed(2),
        allowances: allowances.toFixed(2),
        otHours: "0.00",
        otAllowance: "0.00",
        medicalAllowance: medicalAllowance.toFixed(2),
        fuelAllowance: fuelAllowance.toFixed(2),
        foodAccommodationAllowance: foodAllowance.toFixed(2),
        arrearsAllowance: "0.00",
        grossPay: grossPay.toFixed(2),
        workingDays,
        absentDays: absentDays.toFixed(1),
        perDayRate: perDayRate.toFixed(2),
        absentDeduction: absentDeduction.toFixed(2),
        loanDeduction: loanDeduction.toFixed(2),
        eobiDeduction: eobiDeduction.toFixed(2),
        taxDeduction: taxDeduction.toFixed(2),
        extraIncomeTax: "0.00",
        pfDeduction: pfDeduction.toFixed(2),
        assetBuybackDeduction: "0.00",
        advanceSalaryDeduction: "0.00",
        otherDeductions: "0.00",
        extraIncome: "0.00",
        monthlyBonus: "0.00",
        netPay: Decimal.max(netPay, 0).toFixed(2),
      };
    });

    const [run] = await db
      .insert(hrmsPayrollRuns)
      .values({
        month: parsed.month,
        year: parsed.year,
        status: "draft",
        notes: parsed.notes || null,
        createdBy: session.profileId,
      })
      .returning({ id: hrmsPayrollRuns.id });

    await db.insert(payslips).values(
      values.map((value) => ({
        ...value,
        runId: run.id,
      })),
    );

    revalidatePath("/hrms");
    revalidatePath("/hrms/payroll");
    return { runId: run.id, payslips: values.length };
  });
}

export async function updatePayslipAction(input: {
  payslipId: string;
  allowances?: string;
  otHours?: string;
  otAllowance?: string;
  medicalAllowance?: string;
  fuelAllowance?: string;
  foodAccommodationAllowance?: string;
  arrearsAllowance?: string;
  eobiDeduction?: string;
  taxDeduction?: string;
  extraIncomeTax?: string;
  pfDeduction?: string;
  assetBuybackDeduction?: string;
  advanceSalaryDeduction?: string;
  otherDeductions?: string;
  extraIncome?: string;
  monthlyBonus?: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    await assertPermission("hrms.payroll", "edit");
    const OptMoney = MoneySchema.optional().default("0");
    const parsed = z
      .object({
        payslipId: z.string().uuid(),
        allowances: OptMoney,
        otHours: OptMoney,
        otAllowance: OptMoney,
        medicalAllowance: OptMoney,
        fuelAllowance: OptMoney,
        foodAccommodationAllowance: OptMoney,
        arrearsAllowance: OptMoney,
        eobiDeduction: OptMoney,
        taxDeduction: OptMoney,
        extraIncomeTax: OptMoney,
        pfDeduction: OptMoney,
        assetBuybackDeduction: OptMoney,
        advanceSalaryDeduction: OptMoney,
        otherDeductions: OptMoney,
        extraIncome: OptMoney,
        monthlyBonus: OptMoney,
        notes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    const slip = await db.query.payslips.findFirst({
      where: eq(payslips.id, parsed.payslipId),
      columns: {
        runId: true,
        baseSalary: true,
        absentDeduction: true,
        loanDeduction: true,
      },
    });
    if (!slip) {
      throw new Error("Not Found: Payslip does not exist.");
    }

    const run = await db.query.hrmsPayrollRuns.findFirst({
      where: eq(hrmsPayrollRuns.id, slip.runId),
      columns: { status: true },
    });
    if (!run || run.status !== "draft") {
      throw new Error("Forbidden: Only draft payroll runs can be edited.");
    }

    const itemizedAllowances = new Decimal(parsed.otAllowance)
      .plus(parsed.medicalAllowance)
      .plus(parsed.fuelAllowance)
      .plus(parsed.foodAccommodationAllowance)
      .plus(parsed.arrearsAllowance);
    const totalAllowances = itemizedAllowances.gt(0)
      ? itemizedAllowances
      : new Decimal(parsed.allowances);
    const grossPay = new Decimal(slip.baseSalary)
      .plus(totalAllowances)
      .plus(parsed.extraIncome)
      .plus(parsed.monthlyBonus);
    const totalDeductions = new Decimal(slip.absentDeduction)
      .plus(slip.loanDeduction)
      .plus(parsed.eobiDeduction)
      .plus(parsed.taxDeduction)
      .plus(parsed.extraIncomeTax)
      .plus(parsed.pfDeduction)
      .plus(parsed.assetBuybackDeduction)
      .plus(parsed.advanceSalaryDeduction)
      .plus(parsed.otherDeductions);
    const netPay = Decimal.max(grossPay.minus(totalDeductions), 0);

    await db
      .update(payslips)
      .set({
        allowances: totalAllowances.toFixed(2),
        otHours: new Decimal(parsed.otHours).toFixed(2),
        otAllowance: new Decimal(parsed.otAllowance).toFixed(2),
        medicalAllowance: new Decimal(parsed.medicalAllowance).toFixed(2),
        fuelAllowance: new Decimal(parsed.fuelAllowance).toFixed(2),
        foodAccommodationAllowance: new Decimal(parsed.foodAccommodationAllowance).toFixed(2),
        arrearsAllowance: new Decimal(parsed.arrearsAllowance).toFixed(2),
        grossPay: grossPay.toFixed(2),
        eobiDeduction: new Decimal(parsed.eobiDeduction).toFixed(2),
        taxDeduction: new Decimal(parsed.taxDeduction).toFixed(2),
        extraIncomeTax: new Decimal(parsed.extraIncomeTax).toFixed(2),
        pfDeduction: new Decimal(parsed.pfDeduction).toFixed(2),
        assetBuybackDeduction: new Decimal(parsed.assetBuybackDeduction).toFixed(2),
        advanceSalaryDeduction: new Decimal(parsed.advanceSalaryDeduction).toFixed(2),
        otherDeductions: new Decimal(parsed.otherDeductions).toFixed(2),
        extraIncome: new Decimal(parsed.extraIncome).toFixed(2),
        monthlyBonus: new Decimal(parsed.monthlyBonus).toFixed(2),
        netPay: netPay.toFixed(2),
        notes: parsed.notes || null,
        updatedAt: new Date(),
      })
      .where(eq(payslips.id, parsed.payslipId));

    revalidatePath("/hrms/payroll");
    return { updated: true };
  });
}

export async function approvePayrollRunAction(input: { runId: string }) {
  return safeActionHandler(async () => {
    const session = await assertPermission("hrms.payroll", "edit");
    const parsed = z.object({ runId: z.string().uuid() }).parse(input);

    const run = await db.query.hrmsPayrollRuns.findFirst({
      where: eq(hrmsPayrollRuns.id, parsed.runId),
      columns: { status: true },
    });
    if (!run) {
      throw new Error("Not Found: Payroll run does not exist.");
    }
    if (run.status !== "draft") {
      throw new Error("Forbidden: Only draft payroll runs can be approved.");
    }

    await db
      .update(hrmsPayrollRuns)
      .set({
        status: "approved",
        approvedBy: session.profileId,
        approvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(hrmsPayrollRuns.id, parsed.runId));

    revalidatePath("/hrms/payroll");
    return { updated: true };
  });
}

export async function markPayrollRunPaidAction(input: { runId: string }) {
  return safeActionHandler(async () => {
    const session = await assertPermission("hrms.payroll", "edit");
    const parsed = z.object({ runId: z.string().uuid() }).parse(input);

    const run = await db.query.hrmsPayrollRuns.findFirst({
      where: eq(hrmsPayrollRuns.id, parsed.runId),
      columns: { status: true, month: true, year: true },
    });
    if (!run) {
      throw new Error("Not Found: Payroll run does not exist.");
    }
    if (run.status !== "approved") {
      throw new Error("Forbidden: Only approved payroll runs can be marked paid.");
    }

    const now = new Date();
    const today = todayInKarachi(now);
    const periodLabel = `${run.year}-${pad2(run.month)}`;
    const expenseCode = `SAL-HRMS-${run.year}${pad2(run.month)}-${parsed.runId
      .slice(0, 8)
      .toUpperCase()}`;

    await db.transaction(async (tx) => {
      // Conditional transition prevents two concurrent clicks from both paying
      // the run and posting the salary expense twice.
      const [claimed] = await tx
        .update(hrmsPayrollRuns)
        .set({ status: "paid", paidAt: now, updatedAt: now })
        .where(
          and(eq(hrmsPayrollRuns.id, parsed.runId), eq(hrmsPayrollRuns.status, "approved")),
        )
        .returning({ id: hrmsPayrollRuns.id });
      if (!claimed) {
        throw new Error("Forbidden: Only approved payroll runs can be marked paid.");
      }

      const slipRows = await tx
        .select({
          profileId: payslips.profileId,
          loanDeduction: payslips.loanDeduction,
          netPay: payslips.netPay,
        })
        .from(payslips)
        .where(eq(payslips.runId, parsed.runId));

      const totalNetPay = slipRows.reduce(
        (sum, slip) => sum.plus(new Decimal(slip.netPay || 0)),
        new Decimal(0),
      );

      for (const slip of slipRows) {
        let budget = new Decimal(slip.loanDeduction || 0);
        if (budget.lte(0)) continue;

        const loanRows = await tx
          .select({
            id: employeeLoansPerks.id,
            monthlyDeduction: employeeLoansPerks.monthlyDeduction,
            remainingBalance: employeeLoansPerks.remainingBalance,
          })
          .from(employeeLoansPerks)
          .where(
            and(
              eq(employeeLoansPerks.profileId, slip.profileId),
              eq(employeeLoansPerks.entryType, "loan"),
              eq(employeeLoansPerks.isActive, true),
            ),
          );

        for (const loan of loanRows) {
          if (budget.lte(0)) break;
          const remaining = new Decimal(loan.remainingBalance || 0);
          if (remaining.lte(0)) continue;
          const due = Decimal.min(new Decimal(loan.monthlyDeduction || 0), remaining);
          const take = Decimal.min(due, budget);
          if (take.lte(0)) continue;

          const nextBalance = remaining.minus(take);
          await tx
            .update(employeeLoansPerks)
            .set({
              remainingBalance: nextBalance.toFixed(2),
              isActive: nextBalance.gt(0),
              updatedAt: now,
            })
            .where(eq(employeeLoansPerks.id, loan.id));
          budget = budget.minus(take);
        }
      }

      // Post the paid payroll to Accounts as one paid salary expense. The
      // database trigger tg_expense_to_payable creates the matching paid payable
      // from payment_date; the unique expense_code keeps retries idempotent.
      if (totalNetPay.gt(0)) {
        const existing = await tx.query.expenses.findFirst({
          where: eq(expenses.expenseCode, expenseCode),
          columns: { id: true },
        });
        if (!existing) {
          const category = await tx.query.expenseCategories.findFirst({
            where: eq(expenseCategories.slug, "hr-salaries"),
            columns: { id: true },
          });
          await tx.insert(expenses).values({
            expenseCode,
            categoryId: category?.id ?? null,
            amount: totalNetPay.toFixed(2),
            taxAmount: "0.00",
            vendor: "Payroll",
            paymentMethod: "Bank Transfer",
            paymentDate: today,
            expenseDate: today,
            approvalStatus: "paid",
            approvedBy: session.profileId,
            createdBy: session.profileId,
            remarks: `HRMS payroll ${periodLabel} (${slipRows.length} payslip${
              slipRows.length === 1 ? "" : "s"
            })`,
          });
        }
      }
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/payroll");
    revalidatePath("/accounts/expenses");
    revalidatePath("/accounts/payables");
    return { updated: true };
  });
}

export async function deletePayrollRunAction(input: { runId: string }) {
  return safeActionHandler(async () => {
    await assertPermission("hrms.payroll", "edit");
    const parsed = z.object({ runId: z.string().uuid() }).parse(input);

    const run = await db.query.hrmsPayrollRuns.findFirst({
      where: eq(hrmsPayrollRuns.id, parsed.runId),
      columns: { status: true },
    });
    if (!run) {
      throw new Error("Not Found: Payroll run does not exist.");
    }
    if (run.status !== "draft") {
      throw new Error("Forbidden: Only draft payroll runs can be deleted.");
    }

    await db.delete(hrmsPayrollRuns).where(eq(hrmsPayrollRuns.id, parsed.runId));
    revalidatePath("/hrms/payroll");
    return { deleted: true };
  });
}

/**
 * Removes an asset request. Admin-only: it is the only destructive action on
 * the request queue, and a request that already produced an allotment must be
 * released in the Assets register first so the employee is not silently left
 * holding (or missing) an asset.
 */
export async function deleteAssetRequestAction(input: { requestId: string }) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const parsed = z.object({ requestId: z.string().uuid() }).parse(input);

    const request = await db.query.assetRequests.findFirst({
      where: eq(assetRequests.id, parsed.requestId),
      columns: { id: true, assetId: true, status: true },
    });
    if (!request) {
      throw new Error("Not Found: Asset request does not exist.");
    }
    if (request.assetId) {
      throw new Error(
        "Validation: This request already has an allotted asset. Release it in the Assets register before deleting the request.",
      );
    }

    await db.delete(assetRequests).where(eq(assetRequests.id, parsed.requestId));

    revalidatePath("/hrms");
    revalidatePath("/hrms/asset-requests");
    return { deleted: true };
  });
}

export async function addLoanOrPerkAction(input: {
  profileId?: string;
  entryType: "loan" | "perk";
  title: string;
  amount: string;
  monthlyDeduction?: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const canAssignOthers =
      session.role === "admin" || session.role === "management" || session.role === "accounts";
    const parsed = z
      .object({
        profileId: z.string().uuid().optional(),
        entryType: z.enum(["loan", "perk"]),
        title: z.string().trim().min(1, "Validation: Title is required").max(160),
        amount: MoneySchema,
        monthlyDeduction: MoneySchema,
        notes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    const targetProfileId = canAssignOthers && parsed.profileId ? parsed.profileId : session.profileId;

    if (parsed.entryType === "loan" && Number(parsed.monthlyDeduction) <= 0) {
      throw new Error("Validation: Monthly deduction must be greater than zero for a loan.");
    }

    await db.insert(employeeLoansPerks).values({
      profileId: targetProfileId,
      entryType: parsed.entryType,
      title: parsed.title,
      amount: parsed.amount,
      monthlyDeduction: parsed.monthlyDeduction,
      remainingBalance: parsed.entryType === "loan" ? parsed.amount : "0",
      notes: parsed.notes || null,
      createdBy: session.profileId,
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/payroll");
    return { created: true };
  });
}

export async function submitAssetRequestAction(input: {
  assetCategory: "phone" | "laptop" | "car" | "bike" | "other";
  justification: string;
  urgency?: "low" | "medium" | "high";
  assetCode?: string;
  serialNumber?: string;
  imeiNumber?: string;
  chassisNumber?: string;
  registrationNumber?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        assetCategory: z.enum(["phone", "laptop", "car", "bike", "other"]),
        justification: z.string().trim().min(3, "Validation: Justification is required").max(500),
        urgency: z.enum(["low", "medium", "high"]).default("medium"),
        assetCode: z.string().trim().max(80).optional(),
        serialNumber: z.string().trim().max(80).optional(),
        imeiNumber: z
          .string()
          .trim()
          .regex(/^\d{14,16}$/, "Validation: IMEI must be 14–16 digits")
          .optional()
          .or(z.literal("")),
        chassisNumber: z.string().trim().max(80).optional(),
        registrationNumber: z.string().trim().max(30).optional(),
      })
      .parse(input);

    await db.insert(assetRequests).values({
      profileId: session.profileId,
      assetCategory: parsed.assetCategory,
      assetCode: parsed.assetCode || null,
      serialNumber: parsed.serialNumber || null,
      imeiNumber: parsed.imeiNumber || null,
      chassisNumber: parsed.chassisNumber || null,
      registrationNumber: parsed.registrationNumber || null,
      justification: parsed.justification,
      urgency: parsed.urgency,
      status: "pending",
    });

    revalidatePath("/hrms");
    return { created: true };
  });
}

export async function updateAssetRequestStatusAction(input: {
  requestId: string;
  status: "line_manager_approved" | "approved" | "rejected" | "fulfilled";
  adminNotes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        requestId: z.string().uuid(),
        status: z.enum(["line_manager_approved", "approved", "rejected", "fulfilled"]),
        adminNotes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    const request = await db.query.assetRequests.findFirst({
      where: eq(assetRequests.id, parsed.requestId),
      columns: {
        profileId: true,
        assetCategory: true,
        assetCode: true,
        serialNumber: true,
        imeiNumber: true,
        chassisNumber: true,
        registrationNumber: true,
        justification: true,
      },
    });
    if (!request) {
      throw new Error("Not Found: Asset request does not exist.");
    }
    await assertCanManageEmployee(request.profileId);
    if (request.profileId === session.profileId && session.role !== "admin") {
      throw new Error("Forbidden: You cannot approve your own asset request.");
    }
    if (
      session.role === "team_lead" &&
      parsed.status !== "line_manager_approved" &&
      parsed.status !== "rejected"
    ) {
      throw new Error(
        "Forbidden: Team Leads can only line-manager approve or reject asset requests.",
      );
    }

    await db.transaction(async (tx) => {
      await tx
        .update(assetRequests)
        .set({
          status: parsed.status,
          approvedBy: session.profileId,
          adminNotes: parsed.adminNotes || null,
          updatedAt: new Date(),
        })
        .where(eq(assetRequests.id, parsed.requestId));

      if (parsed.status === "fulfilled") {
        const today = todayInKarachi();
        const [created] = await tx
          .insert(assets)
          .values({
            name: `${request.assetCategory} — ${request.justification.slice(0, 60)}`,
            category: request.assetCategory,
            assetCode: request.assetCode,
            serialNumber: request.serialNumber,
            imeiNumber: request.imeiNumber,
            chassisNumber: request.chassisNumber,
            registrationNumber: request.registrationNumber,
            assignedTo: request.profileId,
            purchaseDate: today,
            status: "active",
            notes: `Fulfilled from asset request ${parsed.requestId.slice(0, 8)}`,
            createdBy: session.profileId,
          })
          .returning({ id: assets.id });

        if (created) {
          await tx.insert(assetAssignments).values({
            assetId: created.id,
            profileId: request.profileId,
            assignedBy: session.profileId,
            notes: "Allotted on request fulfilment",
          });
        }
      }
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/asset-requests");
    revalidatePath("/assets");
    return { updated: true };
  });
}

/**
 * Allots an asset to the employee behind an approved request. Supports either
 * assigning an existing register entry or creating a new asset from the
 * request details, and always writes the assignment trail.
 */
export async function allotAssetRequestAction(input: {
  requestId: string;
  assetId?: string;
  createAsset?: boolean;
  assetName?: string;
  notes?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        requestId: z.string().uuid(),
        assetId: z.string().uuid().optional(),
        createAsset: z.boolean().default(false),
        assetName: z.string().trim().max(160).optional(),
        notes: z.string().trim().max(500).optional(),
      })
      .parse(input);

    const request = await db.query.assetRequests.findFirst({
      where: eq(assetRequests.id, parsed.requestId),
      columns: {
        id: true,
        profileId: true,
        status: true,
        assetCategory: true,
        assetCode: true,
        serialNumber: true,
        imeiNumber: true,
        chassisNumber: true,
        registrationNumber: true,
        justification: true,
        assetId: true,
      },
    });
    if (!request) {
      throw new Error("Not Found: Asset request does not exist.");
    }
    await assertCanManageEmployee(request.profileId);
    if (request.profileId === session.profileId && session.role !== "admin") {
      throw new Error("Forbidden: You cannot allot an asset to yourself from your own request.");
    }

    if (request.assetId) {
      throw new Error("Validation: An asset is already allotted for this request.");
    }
    if (!["pending", "approved"].includes(request.status)) {
      throw new Error("Validation: Only pending or approved requests can be allotted.");
    }

    const today = todayInKarachi();

    const assetId = await db.transaction(async (tx) => {
      let resolvedAssetId = parsed.assetId ?? null;

      if (resolvedAssetId) {
        const asset = await tx.query.assets.findFirst({
          where: eq(assets.id, resolvedAssetId),
          columns: { id: true, assignedTo: true, name: true },
        });
        if (!asset) {
          throw new Error("Not Found: Selected asset does not exist.");
        }
        if (asset.assignedTo && asset.assignedTo !== request.profileId) {
          throw new Error("Validation: That asset is already allotted to another employee.");
        }

        await tx
          .update(assets)
          .set({
            assignedTo: request.profileId,
            status: "assigned",
            updatedAt: new Date(),
          })
          .where(eq(assets.id, resolvedAssetId));
      } else {
        if (!parsed.createAsset) {
          throw new Error("Validation: Choose an existing asset or create a new one.");
        }
        const [created] = await tx
          .insert(assets)
          .values({
            name:
              parsed.assetName?.trim() ||
              `${request.assetCategory} — ${request.justification.slice(0, 60)}`,
            category: request.assetCategory,
            assetCode: request.assetCode,
            serialNumber: request.serialNumber,
            imeiNumber: request.imeiNumber,
            chassisNumber: request.chassisNumber,
            registrationNumber: request.registrationNumber,
            assignedTo: request.profileId,
            purchaseDate: today,
            status: "assigned",
            notes: parsed.notes || `Allotted from asset request ${parsed.requestId.slice(0, 8)}`,
            createdBy: session.profileId,
          })
          .returning({ id: assets.id });
        resolvedAssetId = created.id;
      }

      await tx.insert(assetAssignments).values({
        assetId: resolvedAssetId,
        profileId: request.profileId,
        assignedBy: session.profileId,
        notes: parsed.notes || "Allotted from HRMS asset request",
      });

      await tx
        .update(assetRequests)
        .set({
          status: "fulfilled",
          assetId: resolvedAssetId,
          approvedBy: session.profileId,
          adminNotes: parsed.notes || null,
          updatedAt: new Date(),
        })
        .where(eq(assetRequests.id, parsed.requestId));

      return resolvedAssetId;
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/asset-requests");
    revalidatePath("/assets");
    return { allocated: true, assetId };
  });
}

export async function savePerformanceReviewAction(input: {
  profileId: string;
  quarter: "Q1" | "Q2" | "Q3" | "Q4";
  reviewYear: number;
  kpis?: { name: string; weight: number; managerScore: number; selfScore?: number }[];
  kpiSummary?: string;
  okrs?: { objective: string; keyResult: string; target?: number; actual?: number }[];
  okrSummary?: string;
  overallScore?: string;
  selfScore?: string;
  reviewerNotes?: string;
  cycleStatus?: "draft" | "self_review" | "manager_review";
}) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = z
      .object({
        profileId: z.string().uuid(),
        quarter: z.enum(["Q1", "Q2", "Q3", "Q4"]),
        reviewYear: z.number().int().min(2020).max(2100),
        kpis: z
          .array(
            z.object({
              name: z.string().trim().min(1, "Validation: KPI name is required").max(200),
              weight: z.number().min(0).max(100),
              managerScore: z.number().min(0).max(100),
              selfScore: z.number().min(0).max(100).default(0),
            }),
          )
          .max(12)
          .optional(),
        kpiSummary: z.string().trim().max(500).optional(),
        okrs: z
          .array(
            z.object({
              objective: z.string().trim().min(1, "Validation: Objective is required").max(200),
              keyResult: z.string().trim().min(1, "Validation: Key result is required").max(300),
              target: z.number().min(0).max(1_000_000_000).default(0),
              actual: z.number().min(0).max(1_000_000_000).default(0),
            }),
          )
          .max(20)
          .optional(),
        okrSummary: z.string().trim().max(500).optional(),
        overallScore: MoneySchema.optional(),
        selfScore: MoneySchema.optional(),
        reviewerNotes: z.string().trim().max(1000).optional(),
        cycleStatus: z.enum(["draft", "self_review", "manager_review"]).optional(),
      })
      .parse(input);

    await assertCanManageEmployee(parsed.profileId);

    const weightedKpis = parsed.kpis?.filter((kpi) => kpi.name.trim().length > 0) ?? [];
    const legacyManagerScore = new Decimal(parsed.overallScore || 0);
    const legacySelfScore = new Decimal(parsed.selfScore || 0);

    let managerScore = legacyManagerScore;
    let selfScore = legacySelfScore;
    let kpiPayload: unknown[];

    if (weightedKpis.length > 0) {
      const weightTotal = weightedKpis.reduce(
        (sum, kpi) => sum.plus(kpi.weight || 0),
        new Decimal(0),
      );
      const managerTotal = weightedKpis.reduce(
        (sum, kpi) => sum.plus(new Decimal(kpi.managerScore || 0).mul(kpi.weight || 0)),
        new Decimal(0),
      );
      const selfTotal = weightedKpis.reduce(
        (sum, kpi) => sum.plus(new Decimal(kpi.selfScore || 0).mul(kpi.weight || 0)),
        new Decimal(0),
      );
      if (weightTotal.gt(0)) {
        managerScore = managerTotal.div(weightTotal);
        selfScore = selfTotal.div(weightTotal);
      }
      kpiPayload = weightedKpis.map((kpi) => ({
        name: kpi.name,
        summary: kpi.name,
        weight: kpi.weight,
        managerScore: kpi.managerScore,
        selfScore: kpi.selfScore ?? 0,
      }));
    } else {
      if (!parsed.kpiSummary) {
        throw new Error("Validation: Add at least one KPI or a KPI summary.");
      }
      kpiPayload = [
        {
          name: parsed.kpiSummary,
          summary: parsed.kpiSummary,
          weight: 100,
          managerScore: legacyManagerScore.toNumber(),
          selfScore: legacySelfScore.toNumber(),
        },
      ];
    }

    const values = {
      profileId: parsed.profileId,
      quarter: parsed.quarter,
      reviewYear: parsed.reviewYear,
      kpis: kpiPayload,
      okrs: buildOkrPayload(parsed.okrs, parsed.okrSummary),
      overallScore: Decimal.max(managerScore, 0).toDecimalPlaces(2).toFixed(2),
      selfScore: Decimal.max(selfScore, 0).toDecimalPlaces(2).toFixed(2),
      cycleStatus: parsed.cycleStatus ?? "draft",
      reviewerNotes: parsed.reviewerNotes || null,
      reviewedBy: session.profileId,
      updatedAt: new Date(),
    };

    await db
      .insert(performanceReviews)
      .values(values)
      .onConflictDoUpdate({
        target: [
          performanceReviews.profileId,
          performanceReviews.quarter,
          performanceReviews.reviewYear,
        ],
        set: values,
      });

    revalidatePath("/hrms");
    revalidatePath("/hrms/performance");
    return { saved: true };
  });
}

export async function finalizePerformanceReviewAction(input: { reviewId: string }) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = z.object({ reviewId: z.string().uuid() }).parse(input);

    const review = await db.query.performanceReviews.findFirst({
      where: eq(performanceReviews.id, parsed.reviewId),
      columns: { id: true },
    });
    if (!review) {
      throw new Error("Not Found: Review does not exist.");
    }

    await db
      .update(performanceReviews)
      .set({
        cycleStatus: "finalized",
        finalizedBy: session.profileId,
        finalizedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(performanceReviews.id, parsed.reviewId));

    revalidatePath("/hrms/performance");
    return { finalized: true };
  });
}

/**
 * Employee-query SLA targets are editable from /tickets/sla
 * (`query_sla_settings`) and fall back to the same 4/24/72/120h scale that used
 * to be hardcoded here, so nothing changes until an admin edits them.
 */
export async function createQueryLogAction(input: {
  subject: string;
  category?: string;
  department?: string;
  priority?: "low" | "medium" | "high" | "urgent";
  assignedTo?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        subject: z.string().trim().min(3, "Validation: Query subject is required").max(300),
        category: z.string().trim().max(80).default("general"),
        department: z
          .enum(["operations", "accounts", "hrms", "sales", "it", "general"])
          .default("operations"),
        priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
        assignedTo: z.string().uuid().optional(),
      })
      .parse(input);

    const dueAt = computeQueryDueAt(
      await getQuerySlaHoursFor(parsed.priority, parsed.department),
    );
    const canAssign = session.role === "admin" || session.role === "management";
    const assignee = canAssign ? (parsed.assignedTo ?? null) : null;

    await db.insert(queryLogs).values({
      profileId: session.profileId,
      subject: parsed.subject,
      category: parsed.category,
      department: parsed.department,
      priority: parsed.priority,
      status: assignee ? "assigned" : "open",
      assignedTo: assignee,
      dueAt,
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/queries");
    return { created: true };
  });
}

/**
 * True when the employee's HRMS department matches the department a query was
 * routed to. Queries are addressed to a department ("Accounts", "Operations"),
 * so any member of that department — not just the optional assignee — is the
 * party responsible for answering and resolving it.
 */
async function isEmployeeInDepartment(profileId: string, department: string | null) {
  if (!department) return false;
  const record = await db.query.employeeProfiles.findFirst({
    where: eq(employeeProfiles.profileId, profileId),
    columns: { department: true },
  });
  return (record?.department ?? "").trim().toLowerCase() === department.trim().toLowerCase();
}

export async function resolveQueryLogAction(input: {
  queryId: string;
  resolutionNotes?: string;
  resolutionCategory?: string;
}) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        queryId: z.string().uuid(),
        resolutionNotes: z.string().trim().max(600).optional(),
        resolutionCategory: z.string().trim().max(80).optional(),
      })
      .parse(input);

    const log = await db.query.queryLogs.findFirst({
      where: eq(queryLogs.id, parsed.queryId),
      columns: { profileId: true, firstResponseAt: true, department: true },
    });
    if (!log) {
      throw new Error("Not Found: Query does not exist.");
    }

    if (session.role !== "admin" && session.role !== "management") {
      // A requester can never resolve their own query, even when they belong to
      // the department it was routed to.
      let allowed =
        log.profileId !== session.profileId &&
        (await isEmployeeInDepartment(session.profileId, log.department));
      if (!allowed && session.role === "team_lead" && log.profileId) {
        await assertCanManageEmployee(log.profileId);
        allowed = true;
      }
      if (!allowed) {
        throw new Error(
          "Forbidden: Only Admin, Management, the responsible department, or the requester's Team Lead can resolve this query.",
        );
      }
    }

    const respondedAt = new Date();
    await db
      .update(queryLogs)
      .set({
        status: "resolved",
        firstResponseAt: log.firstResponseAt ?? respondedAt,
        resolvedAt: respondedAt,
        resolutionNotes: parsed.resolutionNotes || null,
        resolutionCategory: parsed.resolutionCategory || null,
      })
      .where(eq(queryLogs.id, parsed.queryId));

    revalidatePath("/hrms");
    revalidatePath("/hrms/queries");
    return { resolved: true };
  });
}

/**
 * Adds a message to a query thread. The responding department (assignee,
 * team lead, admin/management) stamps the first response timestamp so the SLA
 * "time to respond" is measured separately from total resolution time.
 */
export async function respondToQueryAction(input: { queryId: string; message: string }) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = z
      .object({
        queryId: z.string().uuid(),
        message: z.string().trim().min(1, "Validation: Message is required").max(1000),
      })
      .parse(input);

    const log = await db.query.queryLogs.findFirst({
      where: eq(queryLogs.id, parsed.queryId),
      columns: {
        profileId: true,
        assignedTo: true,
        firstResponseAt: true,
        status: true,
        department: true,
      },
    });
    if (!log) {
      throw new Error("Not Found: Query does not exist.");
    }

    const privileged = session.role === "admin" || session.role === "management";
    const isRequester = log.profileId === session.profileId;
    const isAssignee = log.assignedTo === session.profileId;
    // The routed department answers the query. Without this an unassigned query
    // routed to "accounts" could only be answered by Admin/Management.
    const isTargetDepartment =
      !privileged && !isRequester && !isAssignee
        ? await isEmployeeInDepartment(session.profileId, log.department)
        : false;

    if (!privileged && !isRequester && !isAssignee && !isTargetDepartment) {
      if (session.role === "team_lead" && log.profileId) {
        await assertCanManageEmployee(log.profileId);
      } else {
        throw new Error("Forbidden: You cannot respond to this query.");
      }
    }

    const now = new Date();
    const isResponder = !isRequester;
    const nextStatus =
      isResponder && ["open", "assigned"].includes(log.status) ? "in_progress" : log.status;

    await db.transaction(async (tx) => {
      await tx.insert(queryLogMessages).values({
        queryId: parsed.queryId,
        authorId: session.profileId,
        message: parsed.message,
      });

      await tx
        .update(queryLogs)
        .set({
          firstResponseAt:
            isResponder && !log.firstResponseAt ? now : (log.firstResponseAt ?? null),
          status: nextStatus,
        })
        .where(eq(queryLogs.id, parsed.queryId));
    });

    revalidatePath("/hrms");
    revalidatePath("/hrms/queries");
    revalidatePath("/tickets/queries");
    return { added: true };
  });
}

export async function reopenQueryLogAction(input: { queryId: string }) {
  return safeActionHandler(async () => {
    await requireSession();
    const parsed = z.object({ queryId: z.string().uuid() }).parse(input);

    const log = await db.query.queryLogs.findFirst({
      where: eq(queryLogs.id, parsed.queryId),
      columns: { profileId: true, reopenedCount: true, priority: true, department: true },
    });
    if (!log) {
      throw new Error("Not Found: Query does not exist.");
    }
    if (log.profileId) {
      await assertCanManageEmployee(log.profileId);
    }

    const reopenedHours = await getQuerySlaHoursFor(log.priority, log.department);

    await db
      .update(queryLogs)
      .set({
        status: "open",
        resolvedAt: null,
        resolutionNotes: null,
        resolutionCategory: null,
        reopenedCount: log.reopenedCount + 1,
        dueAt: computeQueryDueAt(reopenedHours),
      })
      .where(eq(queryLogs.id, parsed.queryId));

    revalidatePath("/hrms/queries");
    return { reopened: true };
  });
}

const UpdateQuerySlaSettingsSchema = z.object({
  department: z.enum(QUERY_DEPARTMENTS).nullable().default(null),
  urgent: z.coerce.number().min(0.5).max(720),
  high: z.coerce.number().min(0.5).max(720),
  medium: z.coerce.number().min(0.5).max(720),
  low: z.coerce.number().min(0.5).max(720),
});

/**
 * Admin/Management edit the employee-query SLA targets shown next to the ticket
 * SLA card on /tickets/sla. `department = null` saves the global default, a
 * department saves an override for that department only.
 *
 * Saving re-dates every **open** query whose effective target actually changed
 * (`due_at = created_at + hours`, the same rule used at creation), so a revised
 * target applies immediately instead of only to future queries. Resolved
 * queries are never touched. Ticket SLAs live in a different table and are not
 * affected.
 */
export async function updateQuerySlaSettingsAction(
  input: z.infer<typeof UpdateQuerySlaSettingsSchema>,
) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = UpdateQuerySlaSettingsSchema.parse(input);

    const targets = {
      urgent: Number(parsed.urgent),
      high: Number(parsed.high),
      medium: Number(parsed.medium),
      low: Number(parsed.low),
    } as const;

    const before = await getQuerySlaIndex();

    for (const priority of QUERY_PRIORITIES) {
      const hours = String(targets[priority]);
      if (parsed.department === null) {
        await db
          .insert(querySlaSettings)
          .values({ department: null, priority, hours })
          .onConflictDoUpdate({
            target: querySlaSettings.priority,
            targetWhere: sql`department is null`,
            set: { hours, updatedAt: new Date() },
          });
      } else {
        await db
          .insert(querySlaSettings)
          .values({ department: parsed.department, priority, hours })
          .onConflictDoUpdate({
            target: [querySlaSettings.priority, querySlaSettings.department],
            set: { hours, updatedAt: new Date() },
          });
      }
    }

    // Index as it now stands, so we can tell which departments actually moved.
    const after: QuerySlaIndex = {
      global: { ...before.global },
      departments: Object.fromEntries(
        Object.entries(before.departments).map(([key, value]) => [key, { ...value }]),
      ),
    };
    if (parsed.department === null) {
      for (const priority of QUERY_PRIORITIES) after.global[priority] = targets[priority];
    } else {
      after.departments[parsed.department] = {
        ...(after.departments[parsed.department] ?? {}),
        ...targets,
      };
    }

    let recalculated = 0;
    for (const department of QUERY_DEPARTMENTS) {
      for (const priority of QUERY_PRIORITIES) {
        const previous = resolveQuerySlaHours(before, priority, department);
        const next = resolveQuerySlaHours(after, priority, department);
        if (previous === next) continue;

        const updated = await db
          .update(queryLogs)
          .set({
            dueAt: sql`COALESCE(${queryLogs.createdAt}, now()) + (${String(next)}::text || ' hours')::interval`,
          })
          .where(
            and(
              eq(queryLogs.department, department),
              eq(queryLogs.priority, priority),
              ne(queryLogs.status, "resolved"),
            ),
          )
          .returning({ id: queryLogs.id });

        recalculated += updated.length;
      }
    }

    revalidatePath("/tickets/sla");
    revalidatePath("/tickets/queries");
    revalidatePath("/hrms/queries");
    return { updated: true, recalculated };
  });
}
