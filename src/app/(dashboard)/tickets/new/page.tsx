import { Metadata } from "next";
import { Ticket } from "lucide-react";
import { requireSession } from "@/lib/rbac";
import { NewTicketClient } from "@/components/tickets/NewTicketClient";

export const metadata: Metadata = {
  title: "New Ticket · Insurekar BMS",
  description: "Create a new support ticket",
};

export default async function NewTicketPage() {
  await requireSession();

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Ticket className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            New Support Ticket
          </h1>
          <p className="text-sm text-muted-foreground">
            Create a new internal support request
          </p>
        </div>
      </div>

      <NewTicketClient />
    </div>
  );
}
