import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import {
  appSettings,
  clients,
  dealInstallments,
  dealStages,
  deals,
  insuranceCompanies,
  profiles,
} from "@/db/schema";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { buildClientScopeWhere } from "@/db/queries/clients.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import {
  DashboardClient,
  type DashboardDealRow,
  type RenewalReminderRow,
} from "@/components/dashboard/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const scope = await getServerVisibilityScope();
  const whereClause = buildDealScopeWhere(scope);

  const [dealRows, stages, insurers, settingRow, staffRows, renewalClientRows] = await Promise.all([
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
        renewalDate: deals.renewalDate,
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
    db
      .select({
        id: clients.id,
        companyName: clients.companyName,
        fullName: clients.fullName,
        renewalDate: clients.renewalDate,
      })
      .from(clients)
      .where(and(buildClientScopeWhere(scope), isNotNull(clients.renewalDate))),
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
    renewalDate: d.renewalDate ?? null,
    isWon: !!d.stageId && wonSet.has(d.stageId),
    isLost: !!d.stageId && lostSet.has(d.stageId),
    paymentSchedule: d.paymentSchedule,
    assignedDoId: d.assignedDoId,
    teamLeadId: d.teamLeadId,
    teamId: d.teamId,
    createdAt: d.createdAt ? d.createdAt.toISOString() : new Date().toISOString(),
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

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const windowEnd = new Date(today);
  windowEnd.setDate(windowEnd.getDate() + 45);

  const inRenewalWindow = (value: string | null | undefined) => {
    if (!value) return false;
    const date = new Date(`${value.slice(0, 10)}T00:00:00`);
    return date >= today && date <= windowEnd;
  };

  const renewalReminders: RenewalReminderRow[] = [
    ...renewalClientRows
      .filter((c) => inRenewalWindow(c.renewalDate))
      .map((c) => ({
        id: `client-${c.id}`,
        kind: "Client" as const,
        label: c.companyName || c.fullName || "Client",
        renewalDate: (c.renewalDate as string).slice(0, 10),
        href: "/clients",
      })),
    ...serializedDeals
      .filter((d) => !d.isLost && inRenewalWindow(d.renewalDate ?? d.policyEndDate))
      .map((d) => ({
        id: `deal-${d.id}`,
        kind: "Deal" as const,
        label: `${d.dealNumber} · ${d.insuranceCompanyName}`,
        renewalDate: (d.renewalDate ?? d.policyEndDate)!.slice(0, 10),
        href: `/deals/${d.id}`,
      })),
  ].sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));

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
      renewalReminders={renewalReminders}
    />
  );
}
