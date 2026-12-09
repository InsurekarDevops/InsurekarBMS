import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { ticketSlaSettings } from "@/db/schema";
import { getTicketsList } from "@/db/queries/support.queries";
import { assertTeamLeadOrAbove, getServerVisibilityScope } from "@/lib/rbac";
import { SLA_HOURS_BY_PRIORITY } from "@/lib/service-desk";
import { TicketsClient } from "@/components/support/TicketsClient";
import { SlaSettings } from "@/components/support/SlaSettings";

export const dynamic = "force-dynamic";

export default async function TicketsSlaPage() {
  let session;
  try {
    session = await assertTeamLeadOrAbove();
  } catch {
    redirect("/dashboard");
  }

  const scope = await getServerVisibilityScope();
  const [rows, settingRows] = await Promise.all([
    getTicketsList(scope, "sla"),
    db
      .select({ priority: ticketSlaSettings.priority, hours: ticketSlaSettings.hours })
      .from(ticketSlaSettings)
      .orderBy(asc(ticketSlaSettings.priority)),
  ]);

  const configured = new Map(settingRows.map((r) => [r.priority, Number(r.hours)]));
  const settings = (["critical", "high", "medium", "low"] as const).map((priority) => ({
    priority,
    hours: configured.get(priority) ?? SLA_HOURS_BY_PRIORITY[priority],
  }));

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <SlaSettings
        settings={settings}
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
    </div>
  );
}
