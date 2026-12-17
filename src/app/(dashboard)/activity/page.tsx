import { redirect } from "next/navigation";
import { asc, desc, lt } from "drizzle-orm";
import { db } from "@/db";
import {
  dealStageHistory,
  dealStages,
  deals,
  permissionAuditLog,
  profiles,
  teams,
} from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import {
  ActivityClient,
  type ActivityLogRow,
} from "@/components/admin/ActivityClient";

export const dynamic = "force-dynamic";

export default async function ActivityLogPage() {
  try {
    await assertManagementOrAdmin();
  } catch {
    redirect("/dashboard");
  }

  // Automatically purge logs older than 31 days
  const thirtyOneDaysAgo = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
  await db
    .delete(permissionAuditLog)
    .where(lt(permissionAuditLog.createdAt, thirtyOneDaysAgo));

  const [rawLogs, stageHistoryRows, allProfiles, allTeams, allDeals, allStages] =
    await Promise.all([
      db
        .select()
        .from(permissionAuditLog)
        .orderBy(desc(permissionAuditLog.createdAt))
        .limit(300),
      db
        .select()
        .from(dealStageHistory)
        .orderBy(desc(dealStageHistory.createdAt))
        .limit(200),
      db
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
          teamId: profiles.teamId,
        })
        .from(profiles)
        .orderBy(asc(profiles.fullName)),
      db.select({ id: teams.id, name: teams.name }).from(teams),
      db.select({ id: deals.id, dealNumber: deals.dealNumber }).from(deals),
      db.select({ id: dealStages.id, name: dealStages.name }).from(dealStages),
    ]);

  const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
  const teamMap = new Map(allTeams.map((t) => [t.id, t.name]));
  const dealMap = new Map(allDeals.map((d) => [d.id, d.dealNumber]));
  const stageMap = new Map(allStages.map((s) => [s.id, s.name]));

  const permLogs: ActivityLogRow[] = rawLogs.map((r) => {
    const target = profileMap.get(r.targetUserId);
    const actor = r.changedBy ? profileMap.get(r.changedBy) : undefined;
    const teamId = target?.teamId ?? actor?.teamId ?? null;
    return {
      id: r.id,
      targetUserId: r.targetUserId,
      targetUserName: target?.fullName || target?.email || "User",
      changedBy: r.changedBy,
      changedByName: actor?.fullName || actor?.email || "System",
      teamId,
      teamName: teamId ? (teamMap.get(teamId) ?? "—") : "—",
      changeType: r.changeType,
      details: r.details,
      createdAt: r.createdAt.toISOString(),
    };
  });

  const dealLogs: ActivityLogRow[] = stageHistoryRows.map((h) => {
    const actor = h.changedBy ? profileMap.get(h.changedBy) : undefined;
    const teamId = actor?.teamId ?? null;
    const dealNum = dealMap.get(h.dealId) ?? "Deal";
    const fromName = h.fromStageId ? (stageMap.get(h.fromStageId) ?? "—") : "New";
    const toName = h.toStageId ? (stageMap.get(h.toStageId) ?? "—") : "—";
    return {
      id: `deal-${h.id}`,
      targetUserId: h.changedBy ?? "",
      targetUserName: dealNum,
      changedBy: h.changedBy,
      changedByName: actor?.fullName || actor?.email || "System",
      teamId,
      teamName: teamId ? (teamMap.get(teamId) ?? "—") : "—",
      changeType: "deal_stage",
      details: `${dealNum}: ${fromName} → ${toName}${h.note ? ` (${h.note})` : ""}`,
      createdAt: h.createdAt.toISOString(),
    };
  });

  const logs: ActivityLogRow[] = [...permLogs, ...dealLogs]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 500);

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Activity Log</h1>
        <p className="text-sm text-muted-foreground">
          System-wide audit events and security logs (31-day rolling retention).
        </p>
      </div>
      <ActivityClient logs={logs} teams={allTeams} users={allProfiles} />
    </div>
  );
}
