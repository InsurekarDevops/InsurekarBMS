import { redirect } from "next/navigation";
import { getPermissionLevel, requireSession } from "@/lib/rbac";
import { levelAllows } from "@/lib/permissions";
import { NextAppShell } from "@/components/layout/NextAppShell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  let session;
  try {
    session = await requireSession();
  } catch (err) {
    console.error("[DashboardLayout] requireSession failed:", err);
    redirect("/sign-in");
  }

  const canViewPipeline = levelAllows(await getPermissionLevel("deals.pipeline"), "view");

  const permKeys = [
    "accounts.dashboard",
    "accounts.receivables",
    "accounts.payables",
    "accounts.sales",
    "accounts.taxes",
    "accounts.b2b",
    "accounts.installments",
    "operations.invoice_issue",
    "operations.payments",
  ] as const;
  const permLevels = await Promise.all(permKeys.map((key) => getPermissionLevel(key)));
  const perms = Object.fromEntries(
    permKeys.map((key, index) => [key, levelAllows(permLevels[index], "view")]),
  );

  return (
    <NextAppShell
      session={{
        fullName: session.fullName,
        email: session.email,
        role: session.role,
      }}
      canViewPipeline={canViewPipeline}
      perms={perms}
    >
      {children}
    </NextAppShell>
  );
}
