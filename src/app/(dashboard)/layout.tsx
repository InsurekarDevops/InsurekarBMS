import { redirect } from "next/navigation";
import { getPermissionLevels, requireSession } from "@/lib/rbac";
import { levelAllows } from "@/lib/permissions";
import { NextAppShell } from "@/components/layout/NextAppShell";

export const dynamic = "force-dynamic";

const PERM_KEYS = [
  "deals.pipeline",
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

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  let session;
  try {
    session = await requireSession();
  } catch (err) {
    console.error("[DashboardLayout] requireSession failed:", err);
    redirect("/sign-in");
  }

  // One query for the whole shell instead of ten single-key lookups.
  const permLevels = await getPermissionLevels(PERM_KEYS);
  const canViewPipeline = levelAllows(permLevels["deals.pipeline"], "view");
  const perms = Object.fromEntries(
    PERM_KEYS.filter((key) => key !== "deals.pipeline").map((key) => [
      key,
      levelAllows(permLevels[key], "view"),
    ]),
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
