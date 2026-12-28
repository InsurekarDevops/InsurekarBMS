import { asc, desc } from "drizzle-orm";
import { db } from "@/db";
import { employeeProfiles, finalSettlements, leavePolicies, leaveRequests, profiles } from "@/db/schema";
import { getServerVisibilityScope, requireSession } from "@/lib/rbac";
import { toDateInput } from "@/lib/format";
import { LeavesSettlementsClient } from "@/components/hrms/LeavesSettlementsClient";

export const dynamic = "force-dynamic";

export default async function HrmsLeavesPage() {
  const session = await requireSession();
  const scope = await getServerVisibilityScope();

  // Load sequentially so Supavisor reuses a single pooled connection.
  const allProfiles = await db.select({ id: profiles.id, fullName: profiles.fullName, teamId: profiles.teamId }).from(profiles).orderBy(asc(profiles.fullName));
  const allEmpMeta = await db.select({ profileId: employeeProfiles.profileId, employeeCode: employeeProfiles.employeeCode, department: employeeProfiles.department }).from(employeeProfiles);
  const policies = await db.select().from(leavePolicies).orderBy(asc(leavePolicies.leaveType));
  const requests = await db.select().from(leaveRequests).orderBy(desc(leaveRequests.createdAt)).limit(300);
  const settlements = await db.select().from(finalSettlements).orderBy(desc(finalSettlements.createdAt)).limit(200);

  const nameMap = new Map(allProfiles.map((p) => [p.id, p.fullName]));
  const metaMap = new Map(allEmpMeta.map((m) => [m.profileId, m]));

  const scopedProfiles =
    scope.all || session.role === "accounts"
      ? allProfiles
      : scope.role === "team_lead"
        ? allProfiles.filter(
            (p) => p.id === scope.profileId || (p.teamId !== null && scope.ledTeamIds.includes(p.teamId)),
          )
        : allProfiles.filter((p) => p.id === scope.profileId);

  const allowedIds = new Set(scopedProfiles.map((p) => p.id));

  return (
    <LeavesSettlementsClient
      role={session.role}
      currentUserId={session.profileId}
      policies={policies}
      requests={requests
        .filter((r) => allowedIds.has(r.profileId))
        .map((r) => ({
          id: r.id,
          profileId: r.profileId,
          employeeName: nameMap.get(r.profileId) ?? "Unknown",
          leaveType: r.leaveType,
          startDate: toDateInput(r.startDate),
          endDate: toDateInput(r.endDate),
          days: r.days,
          reason: r.reason,
          status: r.status,
          reviewedByName: r.reviewedBy ? (nameMap.get(r.reviewedBy) ?? null) : null,
          createdAt: r.createdAt.toISOString(),
        }))}
      settlements={
        session.role === "admin" || session.role === "management" || session.role === "accounts"
          ? settlements.map((s) => {
              const meta = metaMap.get(s.profileId);
              return {
                id: s.id,
                profileId: s.profileId,
                employeeName: nameMap.get(s.profileId) ?? "Unknown",
                employeeCode: meta?.employeeCode ?? null,
                department: meta?.department ?? null,
                resignationDate: toDateInput(s.resignationDate) || null,
                lastWorkingDay: toDateInput(s.lastWorkingDay),
                settlementMonth: s.settlementMonth,
                settlementYear: s.settlementYear,
                pendingSalary: s.pendingSalary,
                leaveEncashment: s.leaveEncashment,
                pfPayable: s.pfPayable,
                otherDues: s.otherDues,
                loanRecovery: s.loanRecovery,
                advanceRecovery: s.advanceRecovery,
                assetRecovery: s.assetRecovery,
                otherDeductions: s.otherDeductions,
                netSettlement: s.netSettlement,
                status: s.status,
                notes: s.notes,
              };
            })
          : []
      }
      employees={scopedProfiles.map((p) => ({ id: p.id, fullName: p.fullName }))}
    />
  );
}
