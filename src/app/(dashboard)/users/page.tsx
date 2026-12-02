import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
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
      .orderBy(asc(profiles.fullName)),
    db.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name)),
  ]);

  return (
    <UsersClient
      users={profileRows.map((p) => ({
        id: p.id,
        fullName: p.fullName || p.email,
        email: p.email,
        phone: p.phone ?? null,
        designation: p.designation ?? null,
        teamId: p.teamId ?? null,
        role: (p.role as UserRowItem["role"]) ?? "do",
        isLocked: p.isLocked,
      }))}
      teamOptions={teamRows.map((t) => ({ value: t.id, label: t.name }))}
    />
  );
}
