import { redirect } from "next/navigation";
import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ticketSlaSettings, queryLogs, profiles } from "@/db/schema";
import { getTicketsList } from "@/db/queries/support.queries";
import { assertTeamLeadOrAbove, getServerVisibilityScope } from "@/lib/rbac";
import { SLA_HOURS_BY_PRIORITY } from "@/lib/service-desk";
import { getQuerySlaEffectiveMaps } from "@/lib/services/query-sla.service";
import { TicketsClient } from "@/components/support/TicketsClient";
import { SlaSettings } from "@/components/support/SlaSettings";
import { QuerySlaSettings } from "@/components/support/QuerySlaSettings";

export const dynamic = "force-dynamic";

export default async function TicketsSlaPage() {
  let session;
  try {
    session = await assertTeamLeadOrAbove();
  } catch {
    redirect("/dashboard");
  }

  const scope = await getServerVisibilityScope();
  const [rows, settingRows, querySlaSettings] = await Promise.all([
    getTicketsList(scope, "sla"),
    db
      .select({ priority: ticketSlaSettings.priority, hours: ticketSlaSettings.hours })
      .from(ticketSlaSettings)
      .orderBy(asc(ticketSlaSettings.priority)),
    getQuerySlaEffectiveMaps(),
  ]);

  const configured = new Map(settingRows.map((r) => [r.priority, Number(r.hours)]));
  const settings = (["critical", "high", "medium", "low"] as const).map((priority) => ({
    priority,
    hours: configured.get(priority) ?? SLA_HOURS_BY_PRIORITY[priority],
  }));

  const queryRows = await db
    .select({
      id: queryLogs.id,
      department: queryLogs.department,
      priority: queryLogs.priority,
      status: queryLogs.status,
      createdAt: queryLogs.createdAt,
      firstResponseAt: queryLogs.firstResponseAt,
      resolvedAt: queryLogs.resolvedAt,
      dueAt: queryLogs.dueAt,
      employeeName: profiles.fullName,
    })
    .from(queryLogs)
    .leftJoin(profiles, eq(queryLogs.profileId, profiles.id))
    .orderBy(desc(queryLogs.createdAt))
    .limit(500);

  const now = Date.now();
  const queryGroups = new Map<
    string,
    {
      department: string;
      total: number;
      open: number;
      resolved: number;
      breached: number;
      firstResponseMs: number;
      firstResponseCount: number;
      resolutionMs: number;
      resolutionCount: number;
    }
  >();

  for (const q of queryRows) {
    const key = q.department ?? "general";
    const group = queryGroups.get(key) ?? {
      department: key,
      total: 0,
      open: 0,
      resolved: 0,
      breached: 0,
      firstResponseMs: 0,
      firstResponseCount: 0,
      resolutionMs: 0,
      resolutionCount: 0,
    };
    group.total += 1;
    const isResolved = q.status === "resolved";
    if (isResolved) group.resolved += 1;
    else {
      group.open += 1;
      if (q.dueAt && new Date(q.dueAt).getTime() < now) group.breached += 1;
    }
    if (q.firstResponseAt) {
      group.firstResponseMs +=
        new Date(q.firstResponseAt).getTime() - new Date(q.createdAt).getTime();
      group.firstResponseCount += 1;
    }
    if (q.resolvedAt) {
      group.resolutionMs += new Date(q.resolvedAt).getTime() - new Date(q.createdAt).getTime();
      group.resolutionCount += 1;
      if (q.dueAt && new Date(q.resolvedAt).getTime() > new Date(q.dueAt).getTime()) {
        group.breached += 1;
      }
    }
    queryGroups.set(key, group);
  }

  const queryStats = Array.from(queryGroups.values()).sort((a, b) => b.total - a.total);

  const hours = (ms: number, count: number) =>
    count === 0 ? "—" : `${(ms / count / 3_600_000).toFixed(1)}h`;

  const recentQueries = queryRows.filter((q) => q.status !== "resolved").slice(0, 8);

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <SlaSettings
        settings={settings}
        canEdit={session.role === "admin" || session.role === "management"}
      />
      <QuerySlaSettings
        settings={querySlaSettings}
        canEdit={session.role === "admin" || session.role === "management"}
      />
      <TicketsClient
        title="SLA Compliance"
        showSla
        tickets={rows.map((r) => ({
          ...r,
          slaDueAt: r.slaDueAt ? r.slaDueAt.toISOString() : null,
          firstResponseAt: r.firstResponseAt ? r.firstResponseAt.toISOString() : null,
          resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
          createdAt: r.createdAt.toISOString(),
        }))}
      />
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Query Resolution SLA</h2>
            <p className="text-sm text-muted-foreground">
              Employee queries routed to Operations / Accounts, with first-response and resolution
              turnaround by department and priority.
            </p>
          </div>
          <Link href="/hrms/queries" className="text-sm font-medium text-primary hover:underline">
            Open Query Tracking →
          </Link>
        </div>

        <div className="rounded-lg border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground border-b">
              <tr>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Department</th>
                <th className="text-right py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total</th>
                <th className="text-right py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Open</th>
                <th className="text-right py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Resolved</th>
                <th className="text-right py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Avg 1st Response</th>
                <th className="text-right py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Avg Resolution</th>
                <th className="text-right py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">SLA Breached</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {queryStats.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-muted-foreground">
                    No queries logged yet.
                  </td>
                </tr>
              )}
              {queryStats.map((g) => (
                <tr key={g.department} className="hover:bg-muted/30">
                  <td className="py-3 px-4 font-semibold capitalize">{g.department}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{g.total}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{g.open}</td>
                  <td className="py-3 px-4 text-right tabular-nums">{g.resolved}</td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {hours(g.firstResponseMs, g.firstResponseCount)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {hours(g.resolutionMs, g.resolutionCount)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right tabular-nums ${
                      g.breached > 0 ? "text-rose-600 dark:text-rose-400 font-semibold" : ""
                    }`}
                  >
                    {g.breached}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border bg-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground border-b">
              <tr>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Open Query</th>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Department</th>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Priority</th>
                <th className="text-left py-3 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {recentQueries.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-center py-8 text-muted-foreground">
                    No open queries.
                  </td>
                </tr>
              )}
              {recentQueries.map((q) => {
                const overdue = q.dueAt && new Date(q.dueAt).getTime() < now;
                return (
                  <tr key={q.id} className={overdue ? "bg-rose-50/60 dark:bg-rose-950/20" : ""}>
                    <td className="py-3 px-4 font-medium">{q.employeeName ?? "Unknown"}</td>
                    <td className="py-3 px-4 capitalize">{q.department}</td>
                    <td className="py-3 px-4 capitalize">{q.priority}</td>
                    <td
                      className={`py-3 px-4 ${
                        overdue ? "text-rose-600 dark:text-rose-400 font-medium" : ""
                      }`}
                    >
                      {q.dueAt
                        ? new Date(q.dueAt).toLocaleString("en-PK", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : "No SLA"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
