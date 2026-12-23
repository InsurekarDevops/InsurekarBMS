import { redirect } from "next/navigation";
import Decimal from "decimal.js";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import {
  dealStages,
  deals,
  insuranceCompanies,
  profiles,
  teams,
} from "@/db/schema";
import { buildDealScopeWhere, getDealPlanRatios } from "@/db/queries/deals.queries";
import { assertTeamLeadOrAbove, getServerVisibilityScope } from "@/lib/rbac";
import {
  AnalyticsClient,
  type AnalyticsBarPoint,
  type AnalyticsPiePoint,
} from "@/components/analytics/AnalyticsClient";

export const dynamic = "force-dynamic";

function toPiePoints(map: Map<string, Decimal>): AnalyticsPiePoint[] {
  let total = new Decimal(0);
  for (const val of map.values()) total = total.plus(val);
  if (total.lte(0)) return [];

  return Array.from(map.entries())
    .map(([name, val]) => ({
      name,
      value: Number(val.toFixed(2)),
      pct: val.div(total).times(100).toNumber(),
    }))
    .sort((a, b) => b.value - a.value);
}

function toBarPoints(map: Map<string, Decimal>): AnalyticsBarPoint[] {
  return Array.from(map.entries())
    .map(([name, val]) => ({
      name,
      value: Number(val.toFixed(2)),
    }))
    .filter((p) => p.value > 0)
    .sort((a, b) => b.value - a.value);
}

export default async function AnalyticsPage() {
  try {
    await assertTeamLeadOrAbove();
  } catch {
    redirect("/dashboard");
  }

  const scope = await getServerVisibilityScope();
  const whereClause = buildDealScopeWhere(scope);

  const [dealRows, stageRows, insurerRows, profileRows, teamRows] =
    await Promise.all([
      db
        .select({
          id: deals.id,
          grossPremium: deals.grossPremium,
          netPremium: deals.netPremium,
          commissionPercentage: deals.commissionPercentage,
          totalIncome: deals.totalIncome,
          stageId: deals.stageId,
          insuranceCompanyId: deals.insuranceCompanyId,
          assignedDoId: deals.assignedDoId,
          teamId: deals.teamId,
          dealType: deals.dealType,
          policyEndDate: deals.policyEndDate,
        })
        .from(deals)
        .where(whereClause),
      db.select().from(dealStages).orderBy(asc(dealStages.sortOrder)),
      db
        .select({ id: insuranceCompanies.id, name: insuranceCompanies.name })
        .from(insuranceCompanies),
      db
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
        })
        .from(profiles)
        .orderBy(asc(profiles.fullName)),
      db.select({ id: teams.id, name: teams.name }).from(teams),
    ]);

  const planRatios = await getDealPlanRatios(dealRows.map((d) => d.id));
  const stageMap = new Map(stageRows.map((s) => [s.id, s]));
  const insurerMap = new Map(insurerRows.map((i) => [i.id, i.name]));
  const profileMap = new Map(
    profileRows.map((p) => [p.id, p.fullName || p.email]),
  );
  const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));

  const salesByDoMap = new Map<string, Decimal>();
  const dealsPerStageMap = new Map<string, Decimal>();
  const revenueByCompanyMap = new Map<string, Decimal>();
  const teamCommissionMap = new Map<string, Decimal>();
  const companyIncomeMap = new Map<string, Decimal>();
  const renewalStatusMap = new Map<string, Decimal>();

  const now = new Date();
  const in60Days = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

  for (const d of dealRows) {
    const stage = d.stageId ? stageMap.get(d.stageId) : undefined;
    const isLost = stage?.isLost ?? false;
    const isWon = stage?.isWon ?? false;
    const stageName = stage?.name ?? "Unassigned";

    dealsPerStageMap.set(
      stageName,
      (dealsPerStageMap.get(stageName) ?? new Decimal(0)).plus(1),
    );

    if (!isLost) {
      const gp = new Decimal(d.grossPremium ?? 0);
      // Stored generated column (commission + marketing after tax, loading,
      // plus b2b), recognised up to the collected instalment share like the
      // dashboard and income screens.
      const income = new Decimal(d.totalIncome ?? 0).times(
        planRatios.get(d.id) ?? new Decimal(1),
      );

      const doName = d.assignedDoId
        ? (profileMap.get(d.assignedDoId) ?? "Unassigned")
        : "Unassigned";
      salesByDoMap.set(
        doName,
        (salesByDoMap.get(doName) ?? new Decimal(0)).plus(gp),
      );

      const insurerName = d.insuranceCompanyId
        ? (insurerMap.get(d.insuranceCompanyId) ?? "Unassigned")
        : "Unassigned";
      revenueByCompanyMap.set(
        insurerName,
        (revenueByCompanyMap.get(insurerName) ?? new Decimal(0)).plus(gp),
      );
      companyIncomeMap.set(
        insurerName,
        (companyIncomeMap.get(insurerName) ?? new Decimal(0)).plus(income),
      );

      const teamName = d.teamId
        ? (teamMap.get(d.teamId) ?? "Unassigned")
        : "Unassigned";
      teamCommissionMap.set(
        teamName,
        (teamCommissionMap.get(teamName) ?? new Decimal(0)).plus(income),
      );
    }

    if (d.dealType === "renewal" || d.policyEndDate) {
      let statusLabel = "In Progress";
      if (isLost) {
        statusLabel = "Lost";
      } else if (isWon && d.dealType === "renewal") {
        statusLabel = "Renewed";
      } else if (d.policyEndDate) {
        const end = new Date(d.policyEndDate);
        if (end < now) statusLabel = "Overdue";
        else if (end <= in60Days) statusLabel = "Due in 60 Days";
        else statusLabel = "Active (>60 Days)";
      }
      renewalStatusMap.set(
        statusLabel,
        (renewalStatusMap.get(statusLabel) ?? new Decimal(0)).plus(1),
      );
    }
  }

  return (
    <AnalyticsClient
      totalDeals={dealRows.length}
      salesByDo={toBarPoints(salesByDoMap)}
      dealsPerStage={toPiePoints(dealsPerStageMap)}
      revenueByCompany={toBarPoints(revenueByCompanyMap)}
      teamCommission={toBarPoints(teamCommissionMap)}
      companyIncomeShare={toPiePoints(companyIncomeMap)}
      renewalStatus={toPiePoints(renewalStatusMap)}
    />
  );
}
