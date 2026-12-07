import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Ticket } from "lucide-react";
import { sql } from "drizzle-orm";
import { db } from "@/db";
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
  const attachments = await db.execute<{
    id: string;
    message: string;
    attachment_url: string;
    created_at: string;
  }>(sql`
    SELECT id, message, attachment_url, created_at
    FROM public.ticket_messages
    WHERE ticket_id = ${id}
      AND attachment_url IS NOT NULL
      AND deleted_at IS NULL
    ORDER BY created_at DESC
  `);

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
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

      <TicketDetailClient
        ticket={ticket}
        attachments={attachments.map((a) => ({
          id: a.id,
          message: a.message,
          attachmentUrl: a.attachment_url,
          createdAt: String(a.created_at),
        }))}
      />
    </div>
  );
}
