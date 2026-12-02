import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Ticket } from "lucide-react";
import { requireSession } from "@/lib/rbac";
import { getTicketById } from "@/actions/tickets.actions";
import { TicketDetailClient } from "@/components/tickets/TicketDetailClient";

export const metadata: Metadata = {
  title: "Ticket Details · Insurekar BMS",
  description: "View ticket details and updates",
};

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function TicketDetailPage({ params }: PageProps) {
  await requireSession();
  const { id } = await params;

  const result = await getTicketById(id);

  if (result.error || !result.data) {
    notFound();
  }

  const ticket = result.data;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Ticket className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {ticket.ticketNumber}
          </h1>
          <p className="text-sm text-muted-foreground">{ticket.subject}</p>
        </div>
      </div>

      <TicketDetailClient ticket={ticket} />
    </div>
  );
}
