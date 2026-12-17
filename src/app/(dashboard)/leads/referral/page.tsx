import { asc, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/db";
import { profiles, referralLeads, referralPartners, userRoles } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { ReferralLeadsClient, type ReferralLeadItem } from "@/components/leads/ReferralLeadsClient";

export const dynamic = "force-dynamic";

export default async function ReferralLeadsPage() {
  const scope = await getServerVisibilityScope();

  const whereClause = scope.all
    ? undefined
    : scope.role === "team_lead"
      ? scope.ledTeamIds.length > 0
        ? or(
            inArray(referralLeads.assignedTeamId, scope.ledTeamIds),
            eq(referralLeads.assignedTeamLeadId, scope.profileId),
          )
        : eq(referralLeads.assignedTeamLeadId, scope.profileId)
      : eq(referralLeads.assignedDoId, scope.profileId);

  const [leadRows, profileRows, roleRows, partnerRows] = await Promise.all([
    db
      .select()
      .from(referralLeads)
      .where(whereClause)
      .orderBy(desc(referralLeads.createdAt))
      .limit(500),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        teamId: profiles.teamId,
      })
      .from(profiles)
      .orderBy(asc(profiles.fullName)),
    db.select().from(userRoles),
    db.select({ id: referralPartners.id, name: referralPartners.name }).from(referralPartners),
  ]);

  const roleByUser = new Map<string, string>();
  for (const r of roleRows) {
    roleByUser.set(r.userId, r.role);
  }

  const profileMap = new Map(profileRows.map((p) => [p.id, p.fullName || p.email]));

  const partnerSet = Array.from(
    new Set([...partnerRows.map((p) => p.name), ...leadRows.map((l) => l.referralPartnerName)]),
  )
    .map((p) => p.trim())
    .filter(Boolean)
    .sort();

  const teamLeadOptions = profileRows
    .filter((p) => roleByUser.get(p.id) === "team_lead")
    .map((p) => ({
      value: p.id,
      label: p.fullName || p.email,
      sublabel: p.email,
    }));

  const doOptions = profileRows
    .filter((p) => {
      if (roleByUser.get(p.id) !== "do") return false;
      if (scope.role === "team_lead") {
        return !!p.teamId && scope.ledTeamIds.includes(p.teamId);
      }
      return true;
    })
    .map((p) => ({
      value: p.id,
      label: p.fullName || p.email,
      sublabel: p.email,
    }));

  const serialized: ReferralLeadItem[] = leadRows.map((l) => ({
    id: l.id,
    referralPartnerName: l.referralPartnerName,
    referralCommissionAmount: l.referralCommissionAmount,
    clientName: l.clientName,
    phone: l.phone,
    email: l.email,
    nationalIdCnic: l.nationalIdCnic,
    estimatedPremium: l.estimatedPremium,
    status: l.status,
    assignedTeamLeadId: l.assignedTeamLeadId,
    teamLeadName: l.assignedTeamLeadId ? (profileMap.get(l.assignedTeamLeadId) ?? "—") : "—",
    assignedDoId: l.assignedDoId,
    doName: l.assignedDoId ? (profileMap.get(l.assignedDoId) ?? "—") : "—",
    createdAt: l.createdAt.toISOString(),
  }));

  return (
    <ReferralLeadsClient
      role={scope.role}
      leads={serialized}
      partnerOptions={partnerSet.map((p) => ({ value: p, label: p }))}
      teamLeadOptions={teamLeadOptions}
      doOptions={doOptions}
    />
  );
}
