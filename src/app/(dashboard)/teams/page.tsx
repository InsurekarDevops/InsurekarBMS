import { redirect } from "next/navigation";
import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { profiles, teams } from "@/db/schema";
import { assertAdmin } from "@/lib/rbac";
import { TeamsClient } from "@/components/admin/TeamsClient";

export const dynamic = "force-dynamic";

export default async function TeamsPage() {
  try {
    await assertAdmin();
  } catch {
    redirect("/dashboard");
  }

  const [teamRows, profileRows] = await Promise.all([
    db.select().from(teams).orderBy(asc(teams.name)),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        designation: profiles.designation,
        teamId: profiles.teamId,
      })
      .from(profiles)
      .where(
        and(
          eq(profiles.isLocked, false),
          ne(profiles.employmentStatus, "terminated"),
        ),
      )
      .orderBy(asc(profiles.fullName)),
  ]);

  return (
    <TeamsClient
      teams={teamRows.map((t) => ({
        id: t.id,
        name: t.name,
        location: t.location ?? null,
        leadId: t.leadId ?? null,
        members: profileRows
          .filter((p) => p.teamId === t.id)
          .map((p) => ({
            id: p.id,
            fullName: p.fullName || p.email,
            designation: p.designation ?? null,
          })),
      }))}
      staffOptions={profileRows.map((p) => ({
        value: p.id,
        label: p.fullName || p.email,
        sublabel: p.email,
      }))}
    />
  );
}
