import { Metadata } from "next";
import { FileSearch } from "lucide-react";
import { requireSession } from "@/lib/rbac";
import { getClientOptions } from "@/db/queries/operations.queries";
import { NewUnderwritingRequestClient } from "@/components/operations/NewUnderwritingRequestClient";

export const metadata: Metadata = {
  title: "New Underwriting Request · Insurekar BMS",
  description: "Create a new underwriting request",
};

export default async function NewUnderwritingRequestPage() {
  await requireSession();
  const clients = await getClientOptions();

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <FileSearch className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            New Underwriting Request
          </h1>
          <p className="text-sm text-muted-foreground">
            Create a new quotation or underwriting request
          </p>
        </div>
      </div>

      <NewUnderwritingRequestClient clients={clients} />
    </div>
  );
}
