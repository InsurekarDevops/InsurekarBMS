import { and, asc, eq, inArray, isNotNull, or } from "drizzle-orm";
import { db } from "@/db";
import { clients, dealStages, deals, insuranceCompanies, profiles, userRoles } from "@/db/schema";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { RenewalsClient } from "@/components/operations/RenewalsClient";

export const dynamic = "force-dynamic";

export default async function RenewalsPage() {
  const scope = await getServerVisibilityScope();
  const scopeWhere = buildDealScopeWhere(scope);

  const ownerWhere = scope.all
    ? eq(userRoles.role, "do")
    : scope.role === "team_lead" && scope.ledTeamIds.length > 0
      ? and(eq(userRoles.role, "do"), inArray(profiles.teamId, scope.ledTeamIds))
      : null;

  const [dealRows, stageRows, clientRows, companyRows, ownerRows] = await Promise.all([
    db
      .select({
        id: deals.id,
        dealNumber: deals.dealNumber,
        policyNumber: deals.policyNumber,
        clientId: deals.clientId,
        insuranceCompanyId: deals.insuranceCompanyId,
        grossPremium: deals.grossPremium,
        policyEndDate: deals.policyEndDate,
        dealType: deals.dealType,
        stageId: deals.stageId,
        assignedDoId: deals.assignedDoId,
      })
      .from(deals)
      .where(and(scopeWhere, or(isNotNull(deals.policyEndDate), eq(deals.dealType, "renewal"))))
      .orderBy(asc(deals.policyEndDate)),
    db.select().from(dealStages),
    db
      .select({
        id: clients.id,
        companyName: clients.companyName,
        fullName: clients.fullName,
      })
      .from(clients),
    db
      .select({ id: insuranceCompanies.id, name: insuranceCompanies.name })
      .from(insuranceCompanies),
    ownerWhere
      ? db
          .select({
            id: profiles.id,
            fullName: profiles.fullName,
            email: profiles.email,
          })
          .from(profiles)
          .innerJoin(userRoles, eq(userRoles.userId, profiles.id))
          .where(ownerWhere)
          .orderBy(asc(profiles.fullName))
      : Promise.resolve([]),
  ]);

  const wonSet = new Set(stageRows.filter((s) => s.isWon).map((s) => s.id));
  const lostSet = new Set(stageRows.filter((s) => s.isLost).map((s) => s.id));
  const clientMap = new Map(clientRows.map((c) => [c.id, c.companyName || c.fullName || "—"]));
  const companyMap = new Map(companyRows.map((c) => [c.id, c.name]));

  return (
    <RenewalsClient
      rows={dealRows.map((d) => ({
        id: d.id,
        dealNumber: d.dealNumber,
        policyNumber: d.policyNumber ?? null,
        clientName: d.clientId ? (clientMap.get(d.clientId) ?? "—") : "—",
        companyName: d.insuranceCompanyId ? (companyMap.get(d.insuranceCompanyId) ?? "—") : "—",
        grossPremium: d.grossPremium,
        policyEndDate: d.policyEndDate ?? null,
        dealType: d.dealType,
        isWon: !!d.stageId && wonSet.has(d.stageId),
        isLost: !!d.stageId && lostSet.has(d.stageId),
        insuranceCompanyId: d.insuranceCompanyId ?? null,
        assignedDoId: d.assignedDoId ?? null,
      }))}
      companyOptions={companyRows.map((c) => ({ value: c.id, label: c.name }))}
      ownerOptions={ownerRows.map((p) => ({
        value: p.id,
        label: p.fullName || p.email,
        sublabel: p.email,
      }))}
      showOwnerFilter={scope.all || scope.ledTeamIds.length > 0}
    />
  );
}
