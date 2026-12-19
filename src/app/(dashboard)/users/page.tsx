import { redirect } from "next/navigation";
import { clerkClient } from "@clerk/nextjs/server";
import { asc, eq, isNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { branches, profiles, teams, userRoles } from "@/db/schema";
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

  const [profileRows, teamRows, branchRows, terminatedRows] = await Promise.all([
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
        or(
          isNull(profiles.employmentStatus),
          ne(profiles.employmentStatus, "terminated"),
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

  try {
    const clerk = await clerkClient();
    const clerkUsers = await clerk.users.getUserList({ limit: 500 });
    const nowMs = Date.now();
    for (const cu of clerkUsers.data) {
      const latestMs = Math.max(cu.lastActiveAt ?? 0, cu.lastSignInAt ?? 0);
      const iso = latestMs > 0 ? new Date(latestMs).toISOString() : null;
      const isOnline =
        cu.lastActiveAt != null && nowMs - cu.lastActiveAt < 15 * 60 * 1000;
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
        const lastLoginAt =
          (p.clerkUserId ? lastLoginByClerkId.get(p.clerkUserId) : undefined) ??
          lastLoginByEmail.get(p.email.toLowerCase()) ??
          null;
        const isOnline =
          p.id === session.profileId ||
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
