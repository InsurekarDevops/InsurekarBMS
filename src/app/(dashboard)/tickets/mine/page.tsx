import { Metadata } from "next";
import { Ticket } from "lucide-react";
import { requireSession } from "@/lib/rbac";
import { getTickets } from "@/actions/tickets.actions";
import { TicketsListClient } from "@/components/tickets/TicketsListClient";

export const metadata: Metadata = {
  title: "My Tickets · Insurekar BMS",
  description: "My support tickets",
};

export default async function MyTicketsPage() {
  await requireSession();

  const result = await getTickets("mine");
  const tickets = result.data || [];

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Ticket className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My Tickets</h1>
          <p className="text-sm text-muted-foreground">
            Tickets created by you
          </p>
        </div>
      </div>

      <TicketsListClient initialTickets={tickets} view="mine" />
    </div>
  );
}
