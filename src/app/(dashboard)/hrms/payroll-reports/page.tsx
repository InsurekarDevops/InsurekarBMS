import { redirect } from "next/navigation";
import { requireSession } from "@/lib/rbac";
import { loadPayrollCommissionReportData } from "@/lib/services/payroll-commission-report.service";
import { PayrollCommissionReportClient } from "@/components/hrms/PayrollCommissionReportClient";

export const dynamic = "force-dynamic";

export default async function HrmsPayrollReportsPage() {
  const session = await requireSession();
  if (session.role !== "admin" && session.role !== "management" && session.role !== "accounts") {
    redirect("/dashboard");
  }
  const data = await loadPayrollCommissionReportData();

  return <PayrollCommissionReportClient {...data} />;
}
