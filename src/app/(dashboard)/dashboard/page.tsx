import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  appSettings,
  dealInstallments,
  dealStages,
  deals,
  insuranceCompanies,
  profiles,
} from "@/db/schema";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import {
  DashboardClient,
  type DashboardDealRow,
} from "@/components/dashboard/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const scope = await getServerVisibilityScope();
  const whereClause = buildDealScopeWhere(scope);

  const [dealRows, stages, insurers, settingRow, staffRows] = await Promise.all([
    db
      .select({
        id: deals.id,
        dealNumber: deals.dealNumber,
        dealType: deals.dealType,
        grossPremium: deals.grossPremium,
        netPremium: deals.netPremium,
        basePercentage: deals.basePercentage,
        taggedPremium: deals.taggedPremium,
        commissionPercentage: deals.commissionPercentage,
        stageId: deals.stageId,
        insuranceCompanyId: deals.insuranceCompanyId,
        policyEndDate: deals.policyEndDate,
        paymentSchedule: deals.paymentSchedule,
        assignedDoId: deals.assignedDoId,
        teamLeadId: deals.teamLeadId,
        teamId: deals.teamId,
        createdAt: deals.createdAt,
      })
      .from(deals)
      .where(whereClause)
      .orderBy(desc(deals.createdAt)),
    db.select().from(dealStages).orderBy(asc(dealStages.sortOrder)),
    db
      .select({ id: insuranceCompanies.id, name: insuranceCompanies.name })
      .from(insuranceCompanies),
    db.query.appSettings.findFirst({
      where: eq(appSettings.key, "tagged_premium_base_percentage"),
    }),
    scope.all
      ? db
          .select({
            id: profiles.id,
            fullName: profiles.fullName,
            email: profiles.email,
          })
          .from(profiles)
      : scope.role === "team_lead" && scope.ledTeamIds.length > 0
        ? db
            .select({
              id: profiles.id,
              fullName: profiles.fullName,
              email: profiles.email,
            })
            .from(profiles)
            .where(inArray(profiles.teamId, scope.ledTeamIds))
        : Promise.resolve([]),
  ]);

  const wonSet = new Set(stages.filter((s) => s.isWon).map((s) => s.id));
  const lostSet = new Set(stages.filter((s) => s.isLost).map((s) => s.id));

  const dealIds = dealRows.map((d) => d.id);
  const instRows =
    dealIds.length > 0
      ? await db
          .select({
            dealId: dealInstallments.dealId,
            grossPremium: dealInstallments.grossPremium,
            netPremium: dealInstallments.netPremium,
            paidAmount: dealInstallments.paidAmount,
            paymentStatus: dealInstallments.paymentStatus,
          })
          .from(dealInstallments)
          .where(inArray(dealInstallments.dealId, dealIds))
      : [];

  const insurerMap = new Map(insurers.map((i) => [i.id, i.name]));

  const serializedDeals: DashboardDealRow[] = dealRows.map((d) => ({
    id: d.id,
    dealNumber: d.dealNumber,
    dealType: d.dealType,
    grossPremium: d.grossPremium,
    netPremium: d.netPremium,
    basePercentage: d.basePercentage,
    taggedPremium: d.taggedPremium,
    commissionPercentage: d.commissionPercentage,
    stageId: d.stageId,
    insuranceCompanyName: d.insuranceCompanyId
      ? (insurerMap.get(d.insuranceCompanyId) ?? "Unassigned")
      : "Unassigned",
    policyEndDate: d.policyEndDate ?? null,
    isWon: !!d.stageId && wonSet.has(d.stageId),
    isLost: !!d.stageId && lostSet.has(d.stageId),
    paymentSchedule: d.paymentSchedule,
    assignedDoId: d.assignedDoId,
    teamLeadId: d.teamLeadId,
    teamId: d.teamId,
    createdAt: d.createdAt.toISOString(),
  }));

  const serializedStages = stages.map((s) => ({
    id: s.id,
    name: s.name,
    isWon: s.isWon,
    isLost: s.isLost,
  }));

  const staffOptions = staffRows.map((p) => ({
    value: p.id,
    label: p.fullName || p.email,
    sublabel: p.email,
  }));

  return (
    <DashboardClient
      role={scope.role}
      currentUserId={scope.profileId}
      currentTeamId={scope.teamId}
      deals={serializedDeals}
      stages={serializedStages}
      installments={instRows}
      staffOptions={staffOptions}
      defaultBasePercentage={settingRow?.value ?? "13"}
    />
  );
}
