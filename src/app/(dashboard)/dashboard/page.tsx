import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, notInArray, count } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { unstable_cache } from "next/cache";
import Decimal from "decimal.js";
import { db, withDbRetry } from "@/db";
import {
  appSettings,
  clients,
  dealInstallments,
  dealStages,
  deals,
  insuranceCompanies,
  insuranceTypes,
  profiles,
  tickets,
  userTargets,
} from "@/db/schema";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { buildClientScopeWhere } from "@/db/queries/clients.queries";
import { todayInKarachi } from "@/lib/notifications";
import {
  getServerVisibilityScopeForAccountsSections as getServerVisibilityScope,
  type ServerVisibilityScope,
} from "@/lib/rbac";
import { toDateInput } from "@/lib/format";
import {
  DashboardClient,
  type DashboardDealRow,
  type DashboardTargetAlert,
  type RenewalReminderRow,
} from "@/components/dashboard/DashboardClient";
import {
  buildUserProductionScopes,
} from "@/lib/services/target-achievement.service";
import { matchesProductionScope } from "@/lib/services/production-attribution.service";
import { type FinancialInstallmentInput } from "@/lib/services/financial-metrics.service";
import { installmentCollected, planCollectedRatio } from "@/lib/installments";
import {
  dealMatchesSelectedPeriod,
  matchesSelectedTagPeriod,
  type TagPeriodSelection,
} from "@/lib/tag-routing";
import { computePendingTarget } from "@/lib/services/yearly-target.service";

export const dynamic = "force-dynamic";

/**
 * The dashboard is read-heavy and every visit used to re-run seven queries.
 * Cache the request-independent dataset for 30s per visibility scope so repeat
 * visits are instant; deal/master-data actions already call
 * `revalidatePath("/dashboard")` + `revalidateTag("dashboard")` to invalidate
 * it after writes.
 */
const assignedDoProfile = alias(profiles, "dashboard_assigned_do");
const teamLeadProfile = alias(profiles, "dashboard_team_lead");

const loadDashboardData = unstable_cache(
  async (scope: ServerVisibilityScope) => {
    // Bounded so a pooler hiccup fails in seconds with a labelled log line
    // instead of hanging the whole route until the platform timeout.
    return withDbRetry(() => fetchDashboardData(scope), {
      attempts: 2,
      label: "dashboard.dataset",
      timeoutMs: 20_000,
    });
  },
  ["dashboard-dataset-v4"],
  { revalidate: 30, tags: ["dashboard"] },
);

async function fetchDashboardData(scope: ServerVisibilityScope) {
  const whereClause = buildDealScopeWhere(scope);
  const currentTargetMonth = `${todayInKarachi().slice(0, 7)}-01`;

  // Run in small batches (<= 3 concurrent queries) so Supavisor transaction
  // pooling never stalls on a 10-connection burst from a single request.
  const [dealRows, instRows, stages] = await Promise.all([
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
        marketingBudgetPercentage: deals.marketingBudgetPercentage,
        loading: deals.loading,
        b2bCommission: deals.b2bCommission,
        totalIncome: deals.totalIncome,
        stageId: deals.stageId,
        clientCompanyName: clients.companyName,
        clientFullName: clients.fullName,
        insuranceCompanyId: deals.insuranceCompanyId,
        insuranceTypeName: insuranceTypes.name,
        policyStartDate: deals.policyStartDate,
        policyEndDate: deals.policyEndDate,
        renewalDate: deals.renewalDate,
        paymentSchedule: deals.paymentSchedule,
        paymentReceiveDate: deals.paymentReceiveDate,
        taggedMonth: deals.taggedMonth,
        taggedYear: deals.taggedYear,
        assignedDoId: deals.assignedDoId,
        assignedDoName: assignedDoProfile.fullName,
        teamLeadId: deals.teamLeadId,
        teamLeadName: teamLeadProfile.fullName,
        teamId: deals.teamId,
        createdAt: deals.createdAt,
      })
      .from(deals)
      .leftJoin(clients, eq(deals.clientId, clients.id))
      .leftJoin(insuranceTypes, eq(deals.insuranceTypeId, insuranceTypes.id))
      .leftJoin(assignedDoProfile, eq(deals.assignedDoId, assignedDoProfile.id))
      .leftJoin(teamLeadProfile, eq(deals.teamLeadId, teamLeadProfile.id))
      .where(whereClause)
      .orderBy(desc(deals.createdAt)),
    db
      .select({
        dealId: dealInstallments.dealId,
        installmentNumber: dealInstallments.installmentNumber,
        amount: dealInstallments.amount,
        grossPremium: dealInstallments.grossPremium,
        netPremium: dealInstallments.netPremium,
        paidAmount: dealInstallments.paidAmount,
        paymentStatus: dealInstallments.paymentStatus,
        paidDate: dealInstallments.paidDate,
        taggedMonth: dealInstallments.taggedMonth,
        taggedYear: dealInstallments.taggedYear,
      })
      .from(dealInstallments)
      .innerJoin(deals, eq(dealInstallments.dealId, deals.id))
      .where(whereClause),
    db
      .select({
        id: dealStages.id,
        name: dealStages.name,
        isWon: dealStages.isWon,
        isLost: dealStages.isLost,
      })
      .from(dealStages)
      .orderBy(asc(dealStages.sortOrder)),
  ]);

  const [insurers, settingRow, staffRows] = await Promise.all([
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
          .orderBy(asc(profiles.fullName))
      : scope.role === "team_lead" && scope.ledTeamIds.length > 0
        ? db
            .select({
              id: profiles.id,
              fullName: profiles.fullName,
              email: profiles.email,
            })
            .from(profiles)
            .where(inArray(profiles.teamId, scope.ledTeamIds))
            .orderBy(asc(profiles.fullName))
        : Promise.resolve([]),
  ]);

  const [renewalClientRows, currentTargetRow, targetProfileRow, allUserTargets] =
    await Promise.all([
      db
        .select({
          id: clients.id,
          companyName: clients.companyName,
          fullName: clients.fullName,
          renewalDate: clients.renewalDate,
        })
        .from(clients)
        .where(and(buildClientScopeWhere(scope), isNotNull(clients.renewalDate))),
      db.query.userTargets.findFirst({
        where: and(
          eq(userTargets.userId, scope.profileId),
          eq(userTargets.periodMonth, currentTargetMonth),
        ),
        columns: { targetAmount: true },
      }),
      db.query.profiles.findFirst({
        where: eq(profiles.id, scope.profileId),
        columns: { yearlyTarget: true, yearlyTargetYear: true },
      }),
      scope.role === "admin" ||
      scope.role === "management" ||
      scope.role === "accounts" ||
      scope.role === "operation"
        ? db
            .select({
              userId: userTargets.userId,
              periodMonth: userTargets.periodMonth,
              targetAmount: userTargets.targetAmount,
            })
            .from(userTargets)
        : db
            .select({
              userId: userTargets.userId,
              periodMonth: userTargets.periodMonth,
              targetAmount: userTargets.targetAmount,
            })
            .from(userTargets)
            .where(eq(userTargets.userId, scope.profileId)),
    ]);

  return [
    dealRows,
    instRows,
    stages,
    insurers,
    settingRow,
    staffRows,
    renewalClientRows,
    currentTargetRow,
    targetProfileRow,
    allUserTargets,
  ] as const;
}

export default async function DashboardPage() {
  const scope = await getServerVisibilityScope();
  const [
    dealRows,
    instRows,
    stages,
    insurers,
    settingRow,
    staffRows,
    renewalClientRows,
    currentTargetRow,
    targetProfileRow,
    allUserTargets = [],
  ] = await loadDashboardData(scope);

  // Management gets an SLA-delay alert: open tickets whose SLA due time has
  // passed, computed server-side so the count never depends on client clocks.
  const slaDelayed =
    scope.role === "management"
      ? await db
          .select({ total: count() })
          .from(tickets)
          .where(
            and(
              isNull(tickets.deletedAt),
              isNotNull(tickets.slaDueAt),
              lt(tickets.slaDueAt, new Date()),
              notInArray(tickets.status, ["resolved", "closed"]),
            ),
          )
      : [];
  const slaDelayedCount = Number(slaDelayed[0]?.total ?? 0);

  const todayKey = todayInKarachi();

  const wonSet = new Set(stages.filter((s) => s.isWon).map((s) => s.id));
  const lostSet = new Set(stages.filter((s) => s.isLost).map((s) => s.id));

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
    marketingBudgetPercentage: d.marketingBudgetPercentage,
    loading: d.loading,
    b2bCommission: d.b2bCommission,
    totalIncome: d.totalIncome,
    stageId: d.stageId,
    clientName: d.clientCompanyName || d.clientFullName || "—",
    insuranceCompanyName: d.insuranceCompanyId
      ? (insurerMap.get(d.insuranceCompanyId) ?? "Unassigned")
      : "Unassigned",
    insuranceTypeName: d.insuranceTypeName ?? "—",
    policyStartDate: toDateInput(d.policyStartDate) || null,
    policyEndDate: toDateInput(d.policyEndDate) || null,
    renewalDate: toDateInput(d.renewalDate) || null,
    isWon: !!d.stageId && wonSet.has(d.stageId),
    isLost: !!d.stageId && lostSet.has(d.stageId),
    paymentSchedule: d.paymentSchedule,
    paymentReceiveDate: toDateInput(d.paymentReceiveDate) || null,
    taggedMonth: d.taggedMonth ?? null,
    taggedYear: d.taggedYear ?? null,
    assignedDoId: d.assignedDoId,
    assignedDoName: d.assignedDoName || "—",
    teamLeadId: d.teamLeadId,
    teamLeadName: d.teamLeadName || "—",
    teamId: d.teamId,
    createdAt:
      d.createdAt instanceof Date
        ? d.createdAt.toISOString()
        : d.createdAt
          ? new Date(d.createdAt).toISOString()
          : new Date().toISOString(),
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

  // Pending target popup for the signed-in employee. Uses the exact same
  // Tagged Business + taggedMonth/taggedYear routing as the Dashboard Target
  // Strip and Won cards so popup figures always match the Dashboard.
  let targetAlert: DashboardTargetAlert | null = null;
  const monthlyTargetValue = currentTargetRow ? String(currentTargetRow.targetAmount) : null;
  if (monthlyTargetValue && Number(monthlyTargetValue) > 0) {
    const scopedTeamIds = [
      ...scope.ledTeamIds,
      ...(scope.role === "team_lead" && scope.teamId ? [scope.teamId] : []),
    ];
    const scopes = buildUserProductionScopes(scope.role, scope.profileId, scopedTeamIds);
    const currentYearKey = todayKey.slice(0, 4);
    const currentMonthKey = todayKey.slice(0, 7);
    const currentMonthIdx = String(Number(todayKey.slice(5, 7)) - 1);

    const instByDeal = new Map<string, FinancialInstallmentInput[]>();
    for (const row of instRows) {
      const list = instByDeal.get(row.dealId) ?? [];
      list.push({
        dealId: row.dealId,
        amount: row.amount,
        grossPremium: row.grossPremium,
        netPremium: row.netPremium,
        paidAmount: row.paidAmount,
        paymentStatus: row.paymentStatus,
        paidDate: toDateInput(row.paidDate) || null,
        taggedMonth: row.taggedMonth ?? null,
        taggedYear: row.taggedYear ?? null,
      });
      instByDeal.set(row.dealId, list);
    }

    const wonDealRows = serializedDeals.filter(
      (d) => d.isWon && Boolean(d.stageId && wonSet.has(d.stageId)),
    );

    const computeTaggedAchievement = (period: TagPeriodSelection): string => {
      let total = new Decimal(0);
      for (const d of wonDealRows) {
        if (!scopes.some((s) => matchesProductionScope(d, s))) continue;
        const dealInsts = instByDeal.get(d.id) ?? [];
        if (!dealMatchesSelectedPeriod(period, d, dealInsts)) continue;
        const scopedInsts = dealInsts.map((inst) =>
          installmentCollected(inst).gt(0) &&
          matchesSelectedTagPeriod(period, inst.taggedYear, inst.taggedMonth, inst.paidDate)
            ? inst
            : { ...inst, paidAmount: "0", paymentStatus: "due" },
        );
        total = total.plus(
          new Decimal(d.taggedPremium ?? 0).times(planCollectedRatio(scopedInsts)),
        );
      }
      return total.toFixed(2);
    };

    const monthlyAchieved = computeTaggedAchievement({
      periodMode: "month",
      selectedYear: currentYearKey,
      selectedMonth: currentMonthIdx,
      selectedQuarter: "all",
    });
    const monthlyPending = computePendingTarget(monthlyTargetValue, monthlyAchieved);

    const yearlyTargetValue =
      targetProfileRow?.yearlyTarget && Number(targetProfileRow.yearlyTarget) > 0
        ? String(targetProfileRow.yearlyTarget)
        : null;
    const yearlyTargetYear = targetProfileRow?.yearlyTargetYear ?? null;
    let yearlyAchieved: string | null = null;
    let yearlyPending: string | null = null;
    let yearlyPercent: number | null = null;
    if (yearlyTargetValue && String(yearlyTargetYear) === currentYearKey) {
      yearlyAchieved = computeTaggedAchievement({
        periodMode: "month",
        selectedYear: currentYearKey,
        selectedMonth: "all",
        selectedQuarter: "all",
      });
      const pending = computePendingTarget(yearlyTargetValue, yearlyAchieved);
      yearlyPending = pending.pending;
      yearlyPercent = pending.percent;
    }

    if (monthlyPending.isPending) {
      targetAlert = {
        monthLabel: new Date(`${currentMonthKey}-01T00:00:00`).toLocaleString("en-US", {
          month: "long",
          year: "numeric",
        }),
        monthlyTarget: new Decimal(monthlyTargetValue).toFixed(2),
        monthlyAchieved,
        monthlyPending: monthlyPending.pending,
        monthlyPercent: monthlyPending.percent,
        yearlyTarget: yearlyTargetValue,
        yearlyTargetYear: yearlyTargetValue ? yearlyTargetYear : null,
        yearlyAchieved,
        yearlyPending,
        yearlyPercent,
      };
    }
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const windowEnd = new Date(today);
  windowEnd.setDate(windowEnd.getDate() + 45);

  const inRenewalWindow = (value: string | Date | null | undefined) => {
    const iso = toDateInput(value);
    if (!iso) return false;
    const date = new Date(`${iso}T00:00:00`);
    return date >= today && date <= windowEnd;
  };

  const canSeeAllReminders = scope.role === "admin" || scope.role === "management";

  const renewalReminders: RenewalReminderRow[] = [
    ...renewalClientRows
      .filter((c) => inRenewalWindow(c.renewalDate))
      .map((c) => ({
        id: `client-${c.id}`,
        kind: "Client" as const,
        label: c.companyName || c.fullName || "Client",
        renewalDate: toDateInput(c.renewalDate),
        href: `/clients/${c.id}`,
        assignedDoId: null,
      })),
    ...serializedDeals
      .filter(
        (d) =>
          !d.isLost &&
          inRenewalWindow(d.renewalDate ?? d.policyEndDate) &&
          (canSeeAllReminders ||
            scope.role === "team_lead" ||
            d.assignedDoId === scope.profileId),
      )
      .map((d) => ({
        id: `deal-${d.id}`,
        kind: "Deal" as const,
        label: `${d.dealNumber} · ${d.insuranceCompanyName}`,
        renewalDate: toDateInput(d.renewalDate ?? d.policyEndDate),
        href: `/deals/${d.id}`,
        assignedDoId: d.assignedDoId,
      })),
  ].sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));

  return (
    <DashboardClient
      role={scope.role}
      currentUserId={scope.profileId}
      currentTeamId={scope.teamId}
      deals={serializedDeals}
      stages={serializedStages}
      installments={instRows.map((i) => ({
        ...i,
        paidDate: toDateInput(i.paidDate) || null,
      }))}
      staffOptions={staffOptions}
      defaultBasePercentage={settingRow?.value ?? "13"}
      renewalReminders={renewalReminders}
      slaDelayedCount={slaDelayedCount}
      targetAlert={targetAlert}
      userTargets={(allUserTargets ?? []).map((t) => ({
        userId: t.userId,
        periodMonth: String(t.periodMonth),
        targetAmount: String(t.targetAmount),
      }))}
    />
  );
}
