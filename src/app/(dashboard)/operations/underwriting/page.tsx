import { Metadata } from "next";
import { FileSearch } from "lucide-react";
import { requireSession } from "@/lib/rbac";
import { getUnderwritingRequests } from "@/actions/underwriting.actions";
import { UnderwritingListClient } from "@/components/operations/UnderwritingListClient";

export const metadata: Metadata = {
  title: "Underwriting Requests · Insurekar BMS",
  description: "Manage underwriting request pipeline",
};

export default async function UnderwritingPage() {
  const session = await requireSession();
  const canManageChecklist = session.role === "admin" || session.role === "management";

  const result = await getUnderwritingRequests();
  const requests = result.data || [];

  // Calculate KPIs
  const kpis = {
    total: requests.length,
    pending: requests.filter(
      (r) =>
        r.status === "quotation_requested" || r.status === "quotation_received"
    ).length,
    infoRequired: requests.filter((r) => r.status === "information_required")
      .length,
    paymentPending: requests.filter((r) => r.status === "payment_pending")
      .length,
    completed: requests.filter((r) => r.status === "completed").length,
    won: requests.filter((r) => r.status === "won").length,
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <FileSearch className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Underwriting Requests
          </h1>
          <p className="text-sm text-muted-foreground">
            Track quotation requests and underwriting pipeline
          </p>
        </div>
      </div>

      <UnderwritingListClient
        initialRequests={requests}
        kpis={kpis}
        canManageChecklist={canManageChecklist}
      />
    </div>
  );
}
