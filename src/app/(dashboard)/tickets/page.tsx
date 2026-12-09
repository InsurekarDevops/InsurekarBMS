import { Metadata } from "next";
import { Ticket } from "lucide-react";
import { requireSession } from "@/lib/rbac";
import { getTickets } from "@/actions/tickets.actions";
import { TicketsDashboardClient } from "@/components/tickets/TicketsDashboardClient";

export const metadata: Metadata = {
  title: "Support Tickets · Insurekar BMS",
  description: "Internal support ticket dashboard",
};

export default async function TicketsPage() {
  const session = await requireSession();

  const result = await getTickets("mine");
  const myTickets = result.data || [];

  // Calculate KPIs
  const kpis = {
    total: myTickets.length,
    open: myTickets.filter((t) => t.status === "open" || t.status === "new")
      .length,
    inProgress: myTickets.filter((t) => t.status === "in_progress").length,
    waiting: myTickets.filter((t) => t.status === "waiting").length,
    resolved: myTickets.filter((t) => t.status === "resolved").length,
    closed: myTickets.filter((t) => t.status === "closed").length,
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Ticket className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Support Tickets
          </h1>
          <p className="text-sm text-muted-foreground">
            Track and manage internal support requests
          </p>
        </div>
      </div>

      <TicketsDashboardClient
        initialTickets={myTickets}
        kpis={kpis}
        userRole={session.role}
      />
    </div>
  );
}
