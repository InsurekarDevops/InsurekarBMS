import { notFound } from "next/navigation";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import {
  assetRequests,
  employeeAttendance,
  employeeDependents,
  employeeDocuments,
  employeeExpenses,
  employeeLoansPerks,
  employeeProfiles,
  hrmsPayrollRuns,
  payslips,
  performanceReviews,
  profiles,
  queryLogs,
} from "@/db/schema";
import { requireSession } from "@/lib/rbac";
import { HrmsClient, type HrmsSection } from "@/components/hrms/HrmsClient";

export const dynamic = "force-dynamic";

const VALID_SECTIONS: HrmsSection[] = [
  "employees",
  "expenses",
  "attendance",
  "payroll",
  "asset-requests",
  "performance",
  "queries",
];

export default async function HrmsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!VALID_SECTIONS.includes(section as HrmsSection)) {
    notFound();
  }

  const session = await requireSession();
  const sectionKey = section as HrmsSection;

  // Load sequentially: Supavisor (transaction mode) rejects bursts of
  // simultaneously opened connections with "write CONNECT_TIMEOUT", which used
  // to take the whole page down. Sequential awaits reuse one pooled connection.
  const allProfiles = await db.select().from(profiles);
  const allEmpProfiles = await db.select().from(employeeProfiles);

  const allDependents: (typeof employeeDependents.$inferSelect)[] =
    sectionKey === "employees" ? await db.select().from(employeeDependents) : [];
  const allDocuments: (typeof employeeDocuments.$inferSelect)[] =
    sectionKey === "employees" ? await db.select().from(employeeDocuments) : [];
  const allExpenses: (typeof employeeExpenses.$inferSelect)[] =
    sectionKey === "expenses"
      ? await db
          .select()
          .from(employeeExpenses)
          .orderBy(desc(employeeExpenses.createdAt))
          .limit(200)
      : [];
  const allAttendance: (typeof employeeAttendance.$inferSelect)[] =
    sectionKey === "attendance"
      ? await db
          .select()
          .from(employeeAttendance)
          .orderBy(desc(employeeAttendance.attendanceDate))
          .limit(5000)
      : [];
  const allLoansPerks: (typeof employeeLoansPerks.$inferSelect)[] =
    sectionKey === "payroll"
      ? await db
          .select()
          .from(employeeLoansPerks)
          .orderBy(desc(employeeLoansPerks.createdAt))
          .limit(200)
      : [];
  const allPayrollRuns: (typeof hrmsPayrollRuns.$inferSelect)[] =
    sectionKey === "payroll"
      ? await db
          .select()
          .from(hrmsPayrollRuns)
          .orderBy(desc(hrmsPayrollRuns.year), desc(hrmsPayrollRuns.month))
          .limit(36)
      : [];
  const allPayslips: (typeof payslips.$inferSelect)[] =
    sectionKey === "payroll"
      ? await db.select().from(payslips).orderBy(desc(payslips.createdAt)).limit(5000)
      : [];
  const allAssetRequests: (typeof assetRequests.$inferSelect)[] =
    sectionKey === "asset-requests"
      ? await db.select().from(assetRequests).orderBy(desc(assetRequests.createdAt)).limit(200)
      : [];
  const allReviews: (typeof performanceReviews.$inferSelect)[] =
    sectionKey === "performance"
      ? await db
          .select()
          .from(performanceReviews)
          .orderBy(desc(performanceReviews.createdAt))
          .limit(200)
      : [];
  const allQueries: (typeof queryLogs.$inferSelect)[] =
    sectionKey === "queries"
      ? await db.select().from(queryLogs).orderBy(desc(queryLogs.createdAt)).limit(200)
      : [];

  // Compensation is Admin/Management-only; do not ship salaries to the client
  // payload for team leads or DOs.
  const canSeeSalary = session.role === "admin" || session.role === "management";

  const nameMap = new Map(allProfiles.map((p) => [p.id, p.fullName]));
  const empMetaMap = new Map(allEmpProfiles.map((e) => [e.profileId, e]));
  const docCountMap = new Map<string, number>();
  for (const d of allDocuments) {
    docCountMap.set(d.profileId, (docCountMap.get(d.profileId) ?? 0) + 1);
  }

  const scopedProfiles =
    session.role === "admin" || session.role === "management"
      ? allProfiles
      : session.role === "team_lead" && session.teamId
        ? allProfiles.filter((p) => p.teamId === session.teamId || p.id === session.profileId)
        : allProfiles.filter((p) => p.id === session.profileId);

  const allowedIds = new Set(scopedProfiles.map((p) => p.id));

  const employees = scopedProfiles.map((p) => {
    const meta = empMetaMap.get(p.id);
    return {
      id: p.id,
      fullName: p.fullName,
      email: p.email,
      phone: p.phone,
      designation: p.designation,
      employeeCode: meta?.employeeCode ?? null,
      department: meta?.department ?? p.department ?? null,
      cnicNumber: meta?.cnicNumber ?? p.cnicNumber ?? null,
      cnicExpiryDate: meta?.cnicExpiryDate ?? (p.cnicExpiryDate ? String(p.cnicExpiryDate) : null),
      baseSalary: canSeeSalary ? (meta?.baseSalary ?? "0") : "0",
      docCount: docCountMap.get(p.id) ?? 0,
    };
  });

  return (
    <div className="p-6 max-w-[1440px] mx-auto">
      <HrmsClient
        section={section as HrmsSection}
        role={session.role}
        currentUserId={session.profileId}
        employees={employees}
        dependents={allDependents
          .filter((d) => allowedIds.has(d.profileId))
          .map((d) => ({
            id: d.id,
            profileId: d.profileId,
            employeeName: nameMap.get(d.profileId) ?? "Unknown",
            fullName: d.fullName,
            relationship: d.relationship,
            isNominee: d.isNominee,
            nomineeSharePct: d.nomineeSharePercentage,
            phone: d.phone,
          }))}
        expenses={allExpenses
          .filter((e) => allowedIds.has(e.profileId))
          .map((e) => ({
            id: e.id,
            profileId: e.profileId,
            employeeName: nameMap.get(e.profileId) ?? "Unknown",
            expenseType: e.expenseType,
            projectTag: e.projectTag,
            amount: e.amount,
            description: e.description,
            status: e.status,
            receiptUrl: e.receiptUrl,
            receiptName: e.receiptName,
            rejectionReason: e.rejectionReason,
            lineManagerApprovedByName: e.lineManagerApprovedBy
              ? (nameMap.get(e.lineManagerApprovedBy) ?? null)
              : null,
            lineManagerApprovedAt: e.lineManagerApprovedAt
              ? e.lineManagerApprovedAt.toISOString()
              : null,
            adminOpsApprovedByName: e.adminOpsApprovedBy
              ? (nameMap.get(e.adminOpsApprovedBy) ?? null)
              : null,
            adminOpsApprovedAt: e.adminOpsApprovedAt ? e.adminOpsApprovedAt.toISOString() : null,
            accountsSettledByName: e.accountsSettledBy
              ? (nameMap.get(e.accountsSettledBy) ?? null)
              : null,
            accountsSettledAt: e.accountsSettledAt ? e.accountsSettledAt.toISOString() : null,
            accountsNotes: e.accountsNotes,
            createdAt: e.createdAt.toISOString(),
          }))}
        payrollRuns={allPayrollRuns.map((run) => ({
          id: run.id,
          month: run.month,
          year: run.year,
          status: run.status,
          notes: run.notes,
          approvedAt: run.approvedAt ? run.approvedAt.toISOString() : null,
          paidAt: run.paidAt ? run.paidAt.toISOString() : null,
          createdAt: run.createdAt.toISOString(),
        }))}
        payslips={allPayslips
          .filter((slip) => allowedIds.has(slip.profileId))
          .map((slip) => ({
            id: slip.id,
            runId: slip.runId,
            profileId: slip.profileId,
            employeeName: nameMap.get(slip.profileId) ?? "Unknown",
            baseSalary: slip.baseSalary,
            allowances: slip.allowances,
            workingDays: slip.workingDays,
            absentDays: slip.absentDays,
            perDayRate: slip.perDayRate,
            absentDeduction: slip.absentDeduction,
            loanDeduction: slip.loanDeduction,
            otherDeductions: slip.otherDeductions,
            netPay: slip.netPay,
            notes: slip.notes,
          }))}
        attendance={allAttendance
          .filter((a) => allowedIds.has(a.profileId))
          .map((a) => ({
            id: a.id,
            profileId: a.profileId,
            employeeName: nameMap.get(a.profileId) ?? "Unknown",
            attendanceDate: a.attendanceDate,
            checkInTime: a.checkInTime,
            status: a.status,
            notes: a.notes,
            markedByName: a.markedBy ? (nameMap.get(a.markedBy) ?? null) : null,
            createdAt: a.createdAt.toISOString(),
          }))}
        loansPerks={allLoansPerks
          .filter((l) => allowedIds.has(l.profileId))
          .map((l) => ({
            id: l.id,
            profileId: l.profileId,
            employeeName: nameMap.get(l.profileId) ?? "Unknown",
            entryType: l.entryType,
            title: l.title,
            amount: l.amount,
            monthlyDeduction: l.monthlyDeduction,
            remainingBalance: l.remainingBalance,
            notes: l.notes,
          }))}
        assetRequests={allAssetRequests
          .filter((r) => allowedIds.has(r.profileId))
          .map((r) => ({
            id: r.id,
            profileId: r.profileId,
            employeeName: nameMap.get(r.profileId) ?? "Unknown",
            assetCategory: r.assetCategory,
            assetCode: r.assetCode,
            serialNumber: r.serialNumber,
            imeiNumber: r.imeiNumber,
            chassisNumber: r.chassisNumber,
            registrationNumber: r.registrationNumber,
            justification: r.justification,
            urgency: r.urgency,
            status: r.status,
            createdAt: r.createdAt.toISOString(),
          }))}
        reviews={allReviews
          .filter((r) => allowedIds.has(r.profileId))
          .map((r) => ({
            id: r.id,
            profileId: r.profileId,
            employeeName: nameMap.get(r.profileId) ?? "Unknown",
            quarter: r.quarter,
            reviewYear: r.reviewYear,
            kpis: r.kpis,
            okrs: r.okrs,
            overallScore: r.overallScore,
            selfScore: r.selfScore,
            cycleStatus: r.cycleStatus,
            reviewerNotes: r.reviewerNotes,
          }))}
        queries={allQueries
          .filter((q) => !q.profileId || allowedIds.has(q.profileId))
          .map((q) => ({
            id: q.id,
            employeeName: q.profileId ? (nameMap.get(q.profileId) ?? "Unknown") : "System",
            subject: q.subject,
            category: q.category,
            priority: q.priority,
            status: q.status,
            createdAt: q.createdAt.toISOString(),
            dueAt: q.dueAt ? q.dueAt.toISOString() : null,
            resolvedAt: q.resolvedAt ? q.resolvedAt.toISOString() : null,
            resolutionCategory: q.resolutionCategory,
            reopenedCount: q.reopenedCount,
          }))}
      />
    </div>
  );
}
