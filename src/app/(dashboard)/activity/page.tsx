import { redirect } from "next/navigation";
import { desc, lt } from "drizzle-orm";
import { db } from "@/db";
import { permissionAuditLog, profiles, teams } from "@/db/schema";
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

  // Automatically purge logs older than 30 days
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  await db
    .delete(permissionAuditLog)
    .where(lt(permissionAuditLog.createdAt, thirtyDaysAgo));

  const [rawLogs, allProfiles, allTeams] = await Promise.all([
    db
      .select()
      .from(permissionAuditLog)
      .orderBy(desc(permissionAuditLog.createdAt))
      .limit(500),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        teamId: profiles.teamId,
      })
      .from(profiles),
    db.select({ id: teams.id, name: teams.name }).from(teams),
  ]);

  const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
  const teamMap = new Map(allTeams.map((t) => [t.id, t.name]));

  const logs: ActivityLogRow[] = rawLogs.map((r) => {
    const target = profileMap.get(r.targetUserId);
    const actor = r.changedBy ? profileMap.get(r.changedBy) : undefined;
    const teamId = target?.teamId ?? actor?.teamId ?? null;
    return {
      id: r.id,
      targetUserId: r.targetUserId,
      targetUserName: target?.fullName ?? "Unknown User",
      changedBy: r.changedBy,
      changedByName: actor?.fullName ?? "System",
      teamId,
      teamName: teamId ? (teamMap.get(teamId) ?? "—") : "—",
      changeType: r.changeType,
      details: r.details,
      createdAt: r.createdAt.toISOString(),
    };
  });

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Activity Log</h1>
        <p className="text-sm text-muted-foreground">
          System-wide audit events and security logs (30-day rolling retention).
        </p>
      </div>
      <ActivityClient logs={logs} teams={allTeams} users={allProfiles} />
    </div>
  );
}
