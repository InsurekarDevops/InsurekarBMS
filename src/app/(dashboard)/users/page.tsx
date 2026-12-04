import { redirect } from "next/navigation";
import { clerkClient } from "@clerk/nextjs/server";
import { asc, eq, isNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { profiles, teams, userRoles } from "@/db/schema";
import { assertAdmin } from "@/lib/rbac";
import { UsersClient, type UserRowItem } from "@/components/admin/UsersClient";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  try {
    await assertAdmin();
  } catch {
    redirect("/dashboard");
  }

  const [profileRows, teamRows] = await Promise.all([
    db
      .select({
        id: profiles.id,
        clerkUserId: profiles.clerkUserId,
        fullName: profiles.fullName,
        email: profiles.email,
        phone: profiles.phone,
        designation: profiles.designation,
        teamId: profiles.teamId,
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
  ]);

  const lastLoginByClerkId = new Map<string, string | null>();
  const lastLoginByEmail = new Map<string, string | null>();

  try {
    const clerk = await clerkClient();
    const clerkUsers = await clerk.users.getUserList({ limit: 500 });
    for (const cu of clerkUsers.data) {
      const iso = cu.lastSignInAt
        ? new Date(cu.lastSignInAt).toISOString()
        : null;
      lastLoginByClerkId.set(cu.id, iso);
      for (const addr of cu.emailAddresses) {
        lastLoginByEmail.set(addr.emailAddress.toLowerCase(), iso);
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
        return {
          id: p.id,
          fullName: p.fullName || p.email,
          email: p.email,
          phone: p.phone ?? null,
          designation: p.designation ?? null,
          teamId: p.teamId ?? null,
          role: (p.role as UserRowItem["role"]) ?? "do",
          isLocked: p.isLocked,
          lastLoginAt,
        };
      })}
      teamOptions={teamRows.map((t) => ({ value: t.id, label: t.name }))}
    />
  );
}
