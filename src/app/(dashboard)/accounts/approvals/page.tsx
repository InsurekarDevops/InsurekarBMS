import { Metadata } from "next";
import { redirect } from "next/navigation";
import { FileCheck } from "lucide-react";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { getInvoicesForApproval } from "@/actions/invoices.actions";
import { InvoiceApprovalsClient } from "@/components/accounts/InvoiceApprovalsClient";

export const metadata: Metadata = {
  title: "Invoice Approvals · Insurekar BMS",
  description: "Review and approve pending invoices",
};

export default async function InvoiceApprovalsPage() {
  // Management may review the queue; approving/rejecting stays Admin-only
  // (approveInvoiceAction/rejectInvoiceAction call assertAdmin()).
  let session: Awaited<ReturnType<typeof assertManagementOrAdmin>>;
  try {
    session = await assertManagementOrAdmin();
  } catch {
    redirect("/dashboard");
  }

  const result = await getInvoicesForApproval();
  const invoices = result.data || [];

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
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

      <InvoiceApprovalsClient initialInvoices={invoices} isAdmin={session.role === "admin"} />
    </div>
  );
}
