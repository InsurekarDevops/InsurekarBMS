import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Ticket } from "lucide-react";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { profiles, ticketMessages } from "@/db/schema";
import { getServerVisibilityScope, requireSession } from "@/lib/rbac";
import { getTicketById } from "@/actions/tickets.actions";
import { canDeleteTicket, canViewTicket } from "@/lib/service-desk";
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
  const scope = await getServerVisibilityScope();

  const messages = await db
    .select({
      id: ticketMessages.id,
      message: ticketMessages.message,
      attachmentUrl: ticketMessages.attachmentUrl,
      authorName: profiles.fullName,
      createdAt: ticketMessages.createdAt,
    })
    .from(ticketMessages)
    .leftJoin(profiles, eq(ticketMessages.createdBy, profiles.id))
    .where(and(eq(ticketMessages.ticketId, id), isNull(ticketMessages.deletedAt)))
    .orderBy(asc(ticketMessages.createdAt));

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Ticket className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{ticket.ticketNumber}</h1>
          <p className="text-sm text-muted-foreground">{ticket.subject}</p>
        </div>
      </div>

      <TicketDetailClient
        ticket={ticket}
        messages={messages.map((message) => ({
          ...message,
          createdAt: message.createdAt.toISOString(),
        }))}
        canReply={canViewTicket(scope, ticket)}
        canDelete={canDeleteTicket(scope, ticket)}
      />
    </div>
  );
}
