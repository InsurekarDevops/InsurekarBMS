import { redirect } from "next/navigation";
import { asc, desc, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  accountsAuditLog,
  clients,
  dealStageHistory,
  dealStages,
  deals,
  permissionAuditLog,
  profiles,
  tasks,
  teams,
  userRoles,
} from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import {
  ActivityClient,
  type ActivityLogRow,
} from "@/components/admin/ActivityClient";

export const dynamic = "force-dynamic";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value == null) return fallback;
  return String(value);
}

export default async function ActivityLogPage() {
  try {
    await assertManagementOrAdmin();
  } catch {
    redirect("/dashboard");
  }

  // Automatically purge logs older than 45 days (rolling retention)
  const fortyFiveDaysAgo = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
  const cutoffIso = fortyFiveDaysAgo.toISOString();
  await Promise.all([
    db.delete(permissionAuditLog).where(lt(permissionAuditLog.createdAt, fortyFiveDaysAgo)),
    db.execute(sql`DELETE FROM public.activity_log WHERE created_at < ${cutoffIso}::timestamptz`),
  ]);

  const [
    rawLogs,
    stageHistoryRows,
    allProfiles,
    allTeams,
    allDeals,
    allStages,
    roleRows,
    allClients,
    allTasks,
    accountAuditRows,
    triggerActivityRows,
  ] = await Promise.all([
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
    db
      .select({ id: deals.id, dealNumber: deals.dealNumber })
      .from(deals)
      .orderBy(desc(deals.createdAt))
      .limit(500),
    db.select({ id: dealStages.id, name: dealStages.name }).from(dealStages),
    db.select({ userId: userRoles.userId, role: userRoles.role }).from(userRoles),
    db
      .select({
        id: clients.id,
        companyName: clients.companyName,
        fullName: clients.fullName,
      })
      .from(clients)
      .where(isNull(clients.deletedAt))
      .orderBy(asc(clients.companyName))
      .limit(500),
    db
      .select({ id: tasks.id, title: tasks.title })
      .from(tasks)
      .orderBy(desc(tasks.createdAt))
      .limit(500),
    db
      .select()
      .from(accountsAuditLog)
      .orderBy(desc(accountsAuditLog.createdAt))
      .limit(200),
    db.execute<{
      id: string;
      actor_id: string | null;
      module: string | null;
      action: string | null;
      entity_type: string | null;
      entity_id: string | null;
      summary: string | null;
      old_value: unknown;
      new_value: unknown;
      created_at: Date | string;
    }>(sql`
      SELECT id, actor_id, module, action, entity_type, entity_id, summary, old_value, new_value, created_at
      FROM public.activity_log
      ORDER BY created_at DESC
      LIMIT 400
    `),
  ]);

  const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
  const teamMap = new Map(allTeams.map((t) => [t.id, t.name]));
  const dealMap = new Map(allDeals.map((d) => [d.id, d.dealNumber]));
  const stageMap = new Map(allStages.map((s) => [s.id, s.name]));
  const roleMap = new Map(roleRows.map((r) => [r.userId, r.role]));

  const permLogs: ActivityLogRow[] = rawLogs.map((r) => {
    const target = profileMap.get(r.targetUserId);
    const actor = r.changedBy ? profileMap.get(r.changedBy) : undefined;
    const teamId = target?.teamId ?? actor?.teamId ?? null;
    const d = asRecord(r.details);

    let module = "Admin";
    let action = r.changeType;
    let previousValue: string | null = null;
    let newValue: string | null = r.details ? JSON.stringify(r.details) : null;

    if (r.changeType === "notification_read") {
      module = "Notifications";
      action = "Notification read";
      previousValue = "Unread";
      const title = text(d.title, "Notification");
      const message = text(d.message);
      newValue = message ? `${title} — ${message}` : title;
    } else if (r.changeType === "notification_sent") {
      module = "Notifications";
      action = "Notification sent";
      const title = text(d.title, "Notification");
      const message = text(d.message);
      const recipients = Number(d.recipients ?? 0);
      newValue = `${message ? `${title} — ${message}` : title}${
        recipients > 0 ? ` (${recipients} recipient${recipients === 1 ? "" : "s"})` : ""
      }`;
    } else if (r.changeType === "permission_updated") {
      module = "Permissions";
      action = "Permission updated";
      newValue = `${text(d.permKey, "Permission")}: ${text(d.level, "—")}`;
    } else if (r.changeType === "permissions_reset_on_role_change") {
      module = "Permissions";
      action = "Permissions reset";
      newValue = `Role: ${text(d.role, "—")}`;
    }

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
      module,
      action,
      previousValue,
      newValue,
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
      module: "Deals",
      action: "Stage changed",
      previousValue: `${dealNum}: ${fromName}`,
      newValue: `${dealNum}: ${toName}${h.note ? ` (${h.note})` : ""}`,
      createdAt: h.createdAt.toISOString(),
    };
  });

  const accountLogs: ActivityLogRow[] = accountAuditRows.map((a) => {
    const actor = a.actorId ? profileMap.get(a.actorId) : undefined;
    const teamId = actor?.teamId ?? null;
    const oldObj = asRecord(a.oldValue);
    const newObj = asRecord(a.newValue);
    const refLabel = text(newObj.dealNumber || oldObj.dealNumber, a.entityType);
    return {
      id: `acc-${a.id}`,
      targetUserId: a.entityId,
      targetUserName: refLabel,
      changedBy: a.actorId ?? null,
      changedByName: actor?.fullName || actor?.email || "System",
      teamId,
      teamName: teamId ? (teamMap.get(teamId) ?? "—") : "—",
      changeType: a.action,
      details: `${refLabel}: ${a.action.replace(/_/g, " ")}`,
      module: "Accounts & Payments",
      action: a.action.replace(/_/g, " "),
      previousValue: Object.keys(oldObj).length ? JSON.stringify(oldObj) : "—",
      newValue: Object.keys(newObj).length ? JSON.stringify(newObj) : "—",
      createdAt: a.createdAt.toISOString(),
    };
  });

  const triggerLogs: ActivityLogRow[] = triggerActivityRows.map((t) => {
    const actor = t.actor_id ? profileMap.get(t.actor_id) : undefined;
    const teamId = actor?.teamId ?? null;
    const oldObj = asRecord(t.old_value);
    const newObj = asRecord(t.new_value);
    const createdIso =
      t.created_at instanceof Date ? t.created_at.toISOString() : new Date(t.created_at).toISOString();
    return {
      id: `act-${t.id}`,
      targetUserId: t.entity_id ?? t.id,
      targetUserName: t.entity_type || t.module || "System",
      changedBy: t.actor_id ?? null,
      changedByName: actor?.fullName || actor?.email || "System",
      teamId,
      teamName: teamId ? (teamMap.get(teamId) ?? "—") : "—",
      changeType: t.action || "activity",
      details: t.summary || `${t.action || "Updated"} ${t.entity_type || ""}`.trim(),
      module: t.module || "General",
      action: t.summary || t.action || "Updated",
      previousValue: Object.keys(oldObj).length ? JSON.stringify(oldObj) : "—",
      newValue: Object.keys(newObj).length ? JSON.stringify(newObj) : "—",
      createdAt: createdIso,
    };
  });

  const logs: ActivityLogRow[] = [...triggerLogs, ...permLogs, ...dealLogs, ...accountLogs]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 500);

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Activity Log</h1>
        <p className="text-sm text-muted-foreground">
          System-wide audit events, notifications and security logs (45-day rolling retention).
        </p>
      </div>
      <ActivityClient
        logs={logs}
        teams={allTeams}
        users={allProfiles.map((p) => ({
          id: p.id,
          fullName: p.fullName || p.email,
          email: p.email,
          teamId: p.teamId,
          role: roleMap.get(p.id) ?? null,
        }))}
        dealOptions={allDeals.map((d) => ({ value: d.id, label: d.dealNumber }))}
        clientOptions={allClients.map((c) => ({
          value: c.id,
          label: c.companyName || c.fullName || "Unnamed Client",
        }))}
        taskOptions={allTasks.map((t) => ({ value: t.id, label: t.title }))}
      />
    </div>
  );
}
