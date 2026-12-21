import { redirect } from "next/navigation";
import { getPermissionLevels, requireSession } from "@/lib/rbac";
import { levelAllows } from "@/lib/permissions";
import { NextAppShell } from "@/components/layout/NextAppShell";
import { getNotificationsWithUnread } from "@/db/queries/notifications.queries";
import { todayInKarachi, type NotificationItem } from "@/lib/notifications";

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
  "renewals.reminders",
  "hrms.attendance",
] as const;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  let session;
  try {
    session = await requireSession();
  } catch (err) {
    console.error("[DashboardLayout] requireSession failed:", err);
    const message = err instanceof Error ? err.message : "";
    // Send the user somewhere that explains the problem instead of bouncing
    // them back to /sign-in (which looped forever for locked / unprovisioned
    // accounts).
    const reason = message.includes("not been provisioned")
      ? "not-provisioned"
      : message.toLowerCase().includes("locked")
        ? "locked"
        : message.includes("more than one employee record")
          ? "ambiguous"
          : message.includes("Verify your email")
            ? "unverified"
            : "session";
    redirect(`/no-access?reason=${reason}`);
  }

  // Permissions and the initial bell payload load together. A notification
  // failure must never block the app shell.
  const permLevelsPromise = getPermissionLevels(PERM_KEYS);
  const notificationsPromise = getNotificationsWithUnread(
    session.profileId,
    todayInKarachi(),
    20,
  ).catch((err) => {
    console.error("[DashboardLayout] notification load failed:", err);
    return { items: [] as NotificationItem[], unread: 0 };
  });

  const [permLevels, notifications] = await Promise.all([
    permLevelsPromise,
    notificationsPromise,
  ]);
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
        profileId: session.profileId,
        fullName: session.fullName,
        email: session.email,
        role: session.role,
      }}
      canViewPipeline={canViewPipeline}
      perms={perms}
      initialNotifications={notifications.items}
      initialUnread={notifications.unread}
    >
      {children}
    </NextAppShell>
  );
}
