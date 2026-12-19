import { Metadata } from "next";
import { Ticket } from "lucide-react";
import { assertOperationsOrAbove } from "@/lib/rbac";
import { getTickets } from "@/actions/tickets.actions";
import { TicketsListClient } from "@/components/tickets/TicketsListClient";

export const metadata: Metadata = {
  title: "All Tickets · Insurekar BMS",
  description: "Organization-wide tickets",
};

export default async function AllTicketsPage() {
  await assertOperationsOrAbove();

  const result = await getTickets("all");
  const tickets = result.data || [];

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Ticket className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            All Tickets
          </h1>
          <p className="text-sm text-muted-foreground">
            Organization-wide ticket view (Admin/Management only)
          </p>
        </div>
      </div>

      <TicketsListClient initialTickets={tickets} view="all" />
    </div>
  );
}
