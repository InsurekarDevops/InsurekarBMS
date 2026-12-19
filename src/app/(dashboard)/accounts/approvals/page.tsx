import { Metadata } from "next";
import { redirect } from "next/navigation";
import { FileCheck } from "lucide-react";
import { assertAccountsOrAbove } from "@/lib/rbac";
import { getInvoicesForApproval } from "@/actions/invoices.actions";
import { InvoiceApprovalsClient } from "@/components/accounts/InvoiceApprovalsClient";

export const metadata: Metadata = {
  title: "Invoice Approvals · Insurekar BMS",
  description: "Review and approve pending invoices",
};

export default async function InvoiceApprovalsPage() {
  // Admin and Management can review and act on the queue (approve/reject/sent).
  let session: Awaited<ReturnType<typeof assertAccountsOrAbove>>;
  try {
    session = await assertAccountsOrAbove();
  } catch {
    redirect("/dashboard");
  }

  const result = await getInvoicesForApproval();
  const invoices = result.data || [];

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <FileCheck className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invoice Approvals</h1>
          <p className="text-sm text-muted-foreground">
            Review and approve pending invoices before sending to clients
          </p>
        </div>
      </div>

      <InvoiceApprovalsClient
        initialInvoices={invoices}
        canApprove={session.role === "admin" || session.role === "management"}
      />
    </div>
  );
}
