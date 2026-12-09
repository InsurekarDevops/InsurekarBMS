import { redirect } from "next/navigation";
import { getTicketsList } from "@/db/queries/support.queries";
import { getServerVisibilityScope, requireSession } from "@/lib/rbac";
import { TicketsClient } from "@/components/support/TicketsClient";

export const dynamic = "force-dynamic";

export default async function TicketsReportsPage() {
  try {
    await requireSession();
  } catch {
    redirect("/dashboard");
  }

  const scope = await getServerVisibilityScope();
  const rows = await getTicketsList(scope, "reports");

  return (
    <TicketsClient
      title="Service Desk Reports"
      showSummary
      tickets={rows.map((r) => ({
        ...r,
        slaDueAt: r.slaDueAt ? r.slaDueAt.toISOString() : null,
        firstResponseAt: r.firstResponseAt ? r.firstResponseAt.toISOString() : null,
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      }))}
    />
  );
}
