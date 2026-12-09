import { Metadata } from "next";
import { Ticket } from "lucide-react";
import { asc, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { clients, deals, profiles } from "@/db/schema";
import { requireSession } from "@/lib/rbac";
import { NewTicketClient } from "@/components/tickets/NewTicketClient";

export const metadata: Metadata = {
  title: "New Ticket · Insurekar BMS",
  description: "Create a new support ticket",
};

export default async function NewTicketPage() {
  await requireSession();

  const [clientRows, dealRows, profileRows] = await Promise.all([
    db
      .select({
        id: clients.id,
        companyName: clients.companyName,
        fullName: clients.fullName,
      })
      .from(clients)
      .where(isNull(clients.deletedAt))
      .orderBy(asc(clients.companyName))
      .limit(500),
    db
      .select({ id: deals.id, dealNumber: deals.dealNumber })
      .from(deals)
      .where(isNull(deals.deletedAt))
      .orderBy(desc(deals.createdAt))
      .limit(200),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
      })
      .from(profiles)
      .where(eq(profiles.isLocked, false))
      .orderBy(asc(profiles.fullName)),
  ]);

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Ticket className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">New Support Ticket</h1>
          <p className="text-sm text-muted-foreground">Create a new internal support request</p>
        </div>
      </div>

      <NewTicketClient
        clientOptions={clientRows.map((c) => ({
          value: c.id,
          label: c.companyName || c.fullName || "Unnamed Client",
        }))}
        dealOptions={dealRows.map((d) => ({
          value: d.id,
          label: d.dealNumber,
        }))}
        assigneeOptions={profileRows.map((p) => ({
          value: p.id,
          label: p.fullName || p.email,
          sublabel: p.email,
        }))}
      />
    </div>
  );
}
