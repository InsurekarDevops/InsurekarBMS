import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { deals, profiles, userRoles } from "@/db/schema";
import { assertTeamLeadOrAbove, getServerVisibilityScope } from "@/lib/rbac";
import { UnassignedLeadsClient } from "@/components/leads/UnassignedLeadsClient";

export const dynamic = "force-dynamic";

export default async function UnassignedLeadsPage() {
  try {
    await assertTeamLeadOrAbove();
  } catch {
    redirect("/dashboard");
  }

  const scope = await getServerVisibilityScope();
  const ledTeamIds = scope.all ? [] : scope.ledTeamIds;

  // Admin/Management see every unassigned deal; a Team Lead sees the ones that
  // belong to their teams plus the ones with no team yet, which is where the
  // deals they are expected to hand out land.
  const dealWhere = scope.all
    ? isNull(deals.assignedDoId)
    : ledTeamIds.length > 0
      ? and(
          isNull(deals.assignedDoId),
          isNull(deals.deletedAt),
          or(inArray(deals.teamId, ledTeamIds), isNull(deals.teamId)),
        )
      : and(
          isNull(deals.assignedDoId),
          isNull(deals.deletedAt),
          isNull(deals.teamId),
          isNull(deals.teamLeadId),
        );

  const [rows, staffRows] = await Promise.all([
    db
      .select({
        id: deals.id,
        dealNumber: deals.dealNumber,
        dealType: deals.dealType,
        grossPremium: deals.grossPremium,
        createdAt: deals.createdAt,
      })
      .from(deals)
      .where(dealWhere)
      .orderBy(desc(deals.createdAt))
      .limit(200),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        teamId: profiles.teamId,
        role: userRoles.role,
      })
      .from(profiles)
      .leftJoin(userRoles, eq(profiles.id, userRoles.userId))
      .orderBy(asc(profiles.fullName)),
  ]);

  // A Team Lead can only assign people who report into a team they lead.
  const assignableStaff = scope.all
    ? staffRows
    : staffRows.filter((p) => p.teamId !== null && ledTeamIds.includes(p.teamId));

  const doOptions = assignableStaff.map((p) => ({
    value: p.id,
    label: p.fullName || p.email,
    sublabel: p.email,
  }));

  const teamLeadOptions = assignableStaff
    .filter(
      (p) =>
        p.role === "team_lead" ||
        p.role === "admin" ||
        p.role === "management" ||
        (!scope.all && p.id === scope.profileId),
    )
    .map((p) => ({
      value: p.id,
      label: p.fullName || p.email,
      sublabel: p.email,
    }));

  return (
    <UnassignedLeadsClient
      rows={rows.map((d) => ({
        ...d,
        createdAt: d.createdAt.toISOString(),
      }))}
      doOptions={doOptions}
      teamLeadOptions={teamLeadOptions}
    />
  );
}
