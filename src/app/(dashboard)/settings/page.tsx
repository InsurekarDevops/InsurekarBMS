import { redirect } from "next/navigation";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, profiles } from "@/db/schema";
import { requireSession } from "@/lib/rbac";
import {
  SettingsClient,
  type ActiveSessionRow,
} from "@/components/settings/SettingsClient";
import type { NotificationPrefs } from "@/actions/settings.actions";

export const dynamic = "force-dynamic";

const DEFAULT_PREFS: NotificationPrefs = {
  emailRenewals: true,
  emailStageChanges: true,
  emailTaskAssigned: true,
  emailTicketUpdates: true,
};

export default async function SettingsPage() {
  let session;
  try {
    session = await requireSession();
  } catch {
    redirect("/sign-in");
  }

  const [{ sessionId: currentSessionId }, profileRow, prefsRow] =
    await Promise.all([
      auth(),
      db.query.profiles.findFirst({
        where: eq(profiles.id, session.profileId),
      }),
      db.query.appSettings.findFirst({
        where: eq(appSettings.key, `user_prefs:${session.profileId}`),
      }),
    ]);

  let notifications = DEFAULT_PREFS;
  if (prefsRow?.value) {
    try {
      notifications = { ...DEFAULT_PREFS, ...JSON.parse(prefsRow.value) };
    } catch {
      notifications = DEFAULT_PREFS;
    }
  }

  let lastSignInAt: string | null = null;
  const activeSessions: ActiveSessionRow[] = [];

  try {
    const clerk = await clerkClient();
    const me = await clerk.users.getUser(session.clerkUserId);
    lastSignInAt = me.lastSignInAt
      ? new Date(me.lastSignInAt).toISOString()
      : null;

    if (session.role === "admin") {
      const allProfiles = await db
        .select({
          clerkUserId: profiles.clerkUserId,
          fullName: profiles.fullName,
          email: profiles.email,
        })
        .from(profiles)
        .orderBy(asc(profiles.fullName));

      const clerkUsers = allProfiles.filter((p) => Boolean(p.clerkUserId));
      const sessionLists = await Promise.all(
        clerkUsers.map(async (p) => {
          try {
            const list = await clerk.sessions.getSessionList({
              userId: p.clerkUserId!,
              status: "active",
            });
            return list.data.map((s) => ({
              id: s.id,
              userId: s.userId,
              userName: p.fullName || p.email,
              userEmail: p.email,
              device:
                [
                  s.latestActivity?.browserName,
                  s.latestActivity?.deviceType,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Browser",
              ipAddress: s.latestActivity?.ipAddress ?? "—",
              signedInAt: new Date(s.createdAt).toISOString(),
              expiresAt: new Date(s.expireAt).toISOString(),
              isCurrent: s.id === currentSessionId,
            }));
          } catch {
            return [];
          }
        }),
      );
      activeSessions.push(...sessionLists.flat());
    }
  } catch (err) {
    console.error("[SettingsPage] Clerk session lookup failed:", err);
  }

  return (
    <SettingsClient
      profile={{
        fullName: profileRow?.fullName || session.fullName,
        email: profileRow?.email || session.email,
        phone: profileRow?.phone ?? "",
        designation: profileRow?.designation ?? "",
        role: session.role,
        isLocked: profileRow?.isLocked ?? false,
        lastSignInAt,
      }}
      notifications={notifications}
      activeSessions={activeSessions}
    />
  );
}
