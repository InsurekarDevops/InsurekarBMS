import { redirect } from "next/navigation";

/**
 * Payroll lives in HRMS (`/hrms/payroll`). The old Operations route is kept as
 * a redirect so bookmarks keep working, without exposing a second payroll UI.
 */
export default function OperationsPayrollRedirectPage() {
  redirect("/hrms/payroll");
}
