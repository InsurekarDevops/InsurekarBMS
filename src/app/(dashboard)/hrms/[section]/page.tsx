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

  const [
    allProfiles,
    allEmpProfiles,
    allDependents,
    allDocuments,
    allExpenses,
    allAttendance,
    allLoansPerks,
    allAssetRequests,
    allReviews,
    allQueries,
  ] = await Promise.all([
    db.select().from(profiles),
    db.select().from(employeeProfiles),
    db.select().from(employeeDependents),
    db.select().from(employeeDocuments),
    db.select().from(employeeExpenses).orderBy(desc(employeeExpenses.createdAt)).limit(200),
    db.select().from(employeeAttendance).orderBy(desc(employeeAttendance.attendanceDate)).limit(200),
    db.select().from(employeeLoansPerks).orderBy(desc(employeeLoansPerks.createdAt)).limit(200),
    db.select().from(assetRequests).orderBy(desc(assetRequests.createdAt)).limit(200),
    db.select().from(performanceReviews).orderBy(desc(performanceReviews.createdAt)).limit(200),
    db.select().from(queryLogs).orderBy(desc(queryLogs.createdAt)).limit(200),
  ]);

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
      cnicExpiryDate:
        meta?.cnicExpiryDate ??
        (p.cnicExpiryDate ? String(p.cnicExpiryDate) : null),
      baseSalary: meta?.baseSalary ?? "0",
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
            createdAt: e.createdAt.toISOString(),
          }))}
        attendance={allAttendance
          .filter((a) => allowedIds.has(a.profileId))
          .map((a) => ({
            id: a.id,
            profileId: a.profileId,
            employeeName: nameMap.get(a.profileId) ?? "Unknown",
            attendanceDate: a.attendanceDate,
            status: a.status,
            notes: a.notes,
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
            resolvedAt: q.resolvedAt ? q.resolvedAt.toISOString() : null,
          }))}
      />
    </div>
  );
}
