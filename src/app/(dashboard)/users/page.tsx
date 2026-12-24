import { redirect } from "next/navigation";
import { clerkClient } from "@clerk/nextjs/server";
import { and, asc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { branches, deals, profiles, teams, userRoles } from "@/db/schema";
import { assertAdmin } from "@/lib/rbac";
import { UsersClient, type UserRowItem } from "@/components/admin/UsersClient";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  let session: Awaited<ReturnType<typeof assertAdmin>>;
  try {
    session = await assertAdmin();
  } catch {
    redirect("/dashboard");
  }

  const [profileRows, teamRows, branchRows, dealActivityRows, terminatedRows] = await Promise.all([
    db
      .select({
        id: profiles.id,
        clerkUserId: profiles.clerkUserId,
        fullName: profiles.fullName,
        email: profiles.email,
        phone: profiles.phone,
        designation: profiles.designation,
        teamId: profiles.teamId,
        branchId: profiles.branchId,
        isLocked: profiles.isLocked,
        role: userRoles.role,
      })
      .from(profiles)
      .leftJoin(userRoles, eq(profiles.id, userRoles.userId))
      .where(
        and(
          isNotNull(profiles.clerkUserId),
          or(
            isNull(profiles.employmentStatus),
            ne(profiles.employmentStatus, "terminated"),
          ),
        ),
      )
      .orderBy(asc(profiles.fullName)),
    db
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .orderBy(asc(teams.name)),
    db
      .select({ id: branches.id, name: branches.name })
      .from(branches)
      .where(eq(branches.isActive, true))
      .orderBy(asc(branches.name)),
    db
      .select({
        userId: deals.assignedDoId,
        latestAt: sql<string>`max(${deals.createdAt})::text`,
      })
      .from(deals)
      .where(isNull(deals.deletedAt))
      .groupBy(deals.assignedDoId),
    db
      .select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email })
      .from(profiles)
      .where(eq(profiles.employmentStatus, "terminated"))
      .orderBy(asc(profiles.fullName))
      .limit(500),
  ]);

  const lastLoginByClerkId = new Map<string, string | null>();
  const lastLoginByEmail = new Map<string, string | null>();
  const onlineByClerkId = new Map<string, boolean>();
  const onlineByEmail = new Map<string, boolean>();
  const latestDealMsByUser = new Map<string, number>();
  for (const row of dealActivityRows) {
    if (!row.userId || !row.latestAt) continue;
    const ms = new Date(row.latestAt).getTime();
    if (Number.isFinite(ms)) latestDealMsByUser.set(row.userId, ms);
  }

  try {
    const clerk = await clerkClient();
    const clerkUsers = await clerk.users.getUserList({ limit: 500 });
    const nowMs = Date.now();
    // Pull active Clerk sessions for real-time lastActiveAt across the whole app
    const activeSessionLastMs = new Map<string, number>();
    try {
      const sessionsList = await clerk.sessions.getSessionList({
        status: "active",
        limit: 500,
      });
      for (const s of sessionsList.data) {
        const ms = s.lastActiveAt ?? 0;
        const prev = activeSessionLastMs.get(s.userId) ?? 0;
        if (ms > prev) activeSessionLastMs.set(s.userId, ms);
      }
    } catch {
      // Fallback gracefully to user-level timestamps if sessions query fails.
    }

    for (const cu of clerkUsers.data) {
      const sessionMs = activeSessionLastMs.get(cu.id) ?? 0;
      const latestMs = Math.max(sessionMs, cu.lastActiveAt ?? 0, cu.lastSignInAt ?? 0);
      const iso = latestMs > 0 ? new Date(latestMs).toISOString() : null;
      const isOnline =
        latestMs > 0 && nowMs - latestMs < 15 * 60 * 1000;
      lastLoginByClerkId.set(cu.id, iso);
      onlineByClerkId.set(cu.id, isOnline);
      for (const addr of cu.emailAddresses) {
        const lower = addr.emailAddress.toLowerCase();
        lastLoginByEmail.set(lower, iso);
        onlineByEmail.set(lower, isOnline);
      }
    }
  } catch (err) {
    console.error("[UsersPage] Clerk lastSignInAt lookup failed:", err);
  }

  return (
    <UsersClient
      users={profileRows.map((p) => {
        const clerkIso =
          (p.clerkUserId ? lastLoginByClerkId.get(p.clerkUserId) : undefined) ??
          lastLoginByEmail.get(p.email.toLowerCase()) ??
          null;
        const clerkMs = clerkIso ? new Date(clerkIso).getTime() : 0;
        const dealMs = latestDealMsByUser.get(p.id) ?? 0;
        const bestMs = Math.max(clerkMs, dealMs);
        const lastLoginAt = bestMs > 0 ? new Date(bestMs).toISOString() : null;
        const isOnline =
          p.id === session.profileId ||
          (dealMs > 0 && Date.now() - dealMs < 15 * 60 * 1000) ||
          Boolean(
            (p.clerkUserId ? onlineByClerkId.get(p.clerkUserId) : undefined) ??
              onlineByEmail.get(p.email.toLowerCase()),
          );
        return {
          id: p.id,
          fullName: p.fullName || p.email,
          email: p.email,
          phone: p.phone ?? null,
          designation: p.designation ?? null,
          teamId: p.teamId ?? null,
          branchId: p.branchId ?? null,
          role: (p.role as UserRowItem["role"]) ?? "do",
          isLocked: p.isLocked,
          isOnline,
          lastLoginAt,
        };
      })}
      teamOptions={teamRows.map((t) => ({ value: t.id, label: t.name }))}
      branchOptions={branchRows.map((b) => ({ value: b.id, label: b.name }))}
      currentUserId={session.profileId}
      rehireProfiles={terminatedRows.map((p) => ({
        id: p.id,
        fullName: p.fullName || p.email,
        email: p.email,
      }))}
    />
  );
}
