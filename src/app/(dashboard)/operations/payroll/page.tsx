import { desc } from "drizzle-orm";
import { db } from "@/db";
import { payrollRuns, profiles, salaryAdvances } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { PayrollClient } from "@/components/operations/PayrollClient";

export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  await assertManagementOrAdmin();

  const [staffRows, runRows, advanceRows] = await Promise.all([
    db.select().from(profiles).orderBy(profiles.fullName),
    db.select().from(payrollRuns).orderBy(desc(payrollRuns.createdAt)),
    db.select().from(salaryAdvances).orderBy(desc(salaryAdvances.createdAt)),
  ]);

  const staffMap = new Map(staffRows.map((s) => [s.id, s]));

  return (
    <PayrollClient
      employees={staffRows.map((s) => ({
        id: s.id,
        fullName: s.fullName,
        email: s.email,
        designation: s.designation,
        department: s.department,
        monthlySalary: String(s.monthlySalary ?? "0"),
        defaultAllowances: String(s.defaultAllowances ?? "0"),
        defaultDeductions: String(s.defaultDeductions ?? "0"),
        salaryTaxPercentage: String(s.salaryTaxPercentage ?? "0"),
        bankName: s.bankName,
        accountTitle: s.accountTitle,
        iban: s.iban,
      }))}
      runs={runRows.map((r) => {
        const emp = staffMap.get(r.profileId);
        return {
          id: r.id,
          profileId: r.profileId,
          employeeName: emp?.fullName || emp?.email || "—",
          designation: emp?.designation ?? null,
          bankName: emp?.bankName ?? null,
          iban: emp?.iban ?? null,
          periodYear: r.periodYear,
          periodMonth: r.periodMonth,
          grossSalary: String(r.grossSalary),
          allowances: String(r.allowances),
          bonuses: String(r.bonuses),
          commissionAmount: String(r.commissionAmount),
          reimbursementAmount: String(r.reimbursementAmount),
          taxAmount: String(r.taxAmount),
          deductions: String(r.deductions),
          advanceDeduction: String(r.advanceDeduction),
          netSalary: String(r.netSalary),
          status: r.status,
          paymentMode: r.paymentMode,
          transactionReference: r.transactionReference,
          notes: r.notes,
        };
      })}
      advances={advanceRows.map((a) => {
        const emp = staffMap.get(a.profileId);
        return {
          id: a.id,
          profileId: a.profileId,
          employeeName: emp?.fullName || emp?.email || "—",
          amount: String(a.amount),
          monthlyDeduction: String(a.monthlyDeduction),
          remainingBalance: String(a.remainingBalance),
          status: a.status,
          reason: a.reason,
          issuedDate: String(a.issuedDate),
        };
      })}
    />
  );
}
