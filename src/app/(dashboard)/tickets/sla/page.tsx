import { redirect } from "next/navigation";
import { getTicketsList } from "@/db/queries/support.queries";
import { assertTeamLeadOrAbove, getServerVisibilityScope } from "@/lib/rbac";
import { TicketsClient } from "@/components/support/TicketsClient";

export const dynamic = "force-dynamic";

export default async function TicketsSlaPage() {
  try {
    await assertTeamLeadOrAbove();
  } catch {
    redirect("/dashboard");
  }

  const scope = await getServerVisibilityScope();
  const rows = await getTicketsList(scope, "sla");

  return (
    <TicketsClient
      title="SLA Compliance"
      showSla
      tickets={rows.map((r) => ({
        ...r,
        slaDueAt: r.slaDueAt ? r.slaDueAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      }))}
    />
  );
}
