import "server-only";
import Decimal from "decimal.js";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  dealInstallments,
  dealStages,
  deals,
  insuranceCompanies,
  insuranceTypes,
  leadSources,
  profiles,
  teams,
} from "@/db/schema";
import { planCollectedRatio, projectPaidInstallmentSlices } from "@/lib/installments";
import type { ServerVisibilityScope } from "@/lib/rbac";
import type { DealListFilters, DealSortKey, SortDirection } from "@/lib/table-filters";

export interface KeysetCursor {
  createdAt: Date;
  id: string;
}

/**
 * Collected share (0..1) of each deal's instalment plan. Deals with no
 * instalment rows are single-payment deals and count as fully collected, so
 * their stored tagged premium is unchanged. Used to apply the same
 * "tag only when paid" recognition on list/analytics screens that the
 * dashboard and deal detail already use.
 */
export async function getDealPlanRatios(dealIds: string[]): Promise<Map<string, Decimal>> {
  const uniqueIds = Array.from(new Set(dealIds.filter(Boolean)));
  if (uniqueIds.length === 0) return new Map();

  const rows = await db
    .select({
      dealId: dealInstallments.dealId,
      amount: dealInstallments.amount,
      grossPremium: dealInstallments.grossPremium,
      netPremium: dealInstallments.netPremium,
      paidAmount: dealInstallments.paidAmount,
      paymentStatus: dealInstallments.paymentStatus,
    })
    .from(dealInstallments)
    .where(inArray(dealInstallments.dealId, uniqueIds));

  const byDeal = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = byDeal.get(row.dealId);
    if (list) list.push(row);
    else byDeal.set(row.dealId, [row]);
  }

  const ratios = new Map<string, Decimal>();
  for (const id of uniqueIds) {
    ratios.set(id, planCollectedRatio(byDeal.get(id) ?? []));
  }
  return ratios;
}

export function buildDealScopeWhere(scope: ServerVisibilityScope): SQL | undefined {
  const notDeleted = isNull(deals.deletedAt);
  if (scope.all) return notDeleted;

  const accessFilter =
    scope.role === "team_lead"
      ? scope.ledTeamIds.length > 0
        ? or(
            inArray(deals.teamId, scope.ledTeamIds),
            eq(deals.teamLeadId, scope.profileId),
            eq(deals.assignedDoId, scope.profileId),
          )
        : or(eq(deals.teamLeadId, scope.profileId), eq(deals.assignedDoId, scope.profileId))
      : eq(deals.assignedDoId, scope.profileId);

  return and(notDeleted, accessFilter);
}

/**
 * Turns the Deals toolbar into SQL. Search is matched against the deal number,
 * client name and insurer name, i.e. exactly what the table displays.
 */
export function buildDealFilterWhere(filters: DealListFilters): SQL | undefined {
  const parts: SQL[] = [];
  if (filters.clientId) parts.push(eq(deals.clientId, filters.clientId));
  if (filters.companyId) parts.push(eq(deals.insuranceCompanyId, filters.companyId));
  if (filters.stageId) parts.push(eq(deals.stageId, filters.stageId));
  if (filters.doId) parts.push(eq(deals.assignedDoId, filters.doId));
  if (filters.insuranceTypeId) parts.push(eq(deals.insuranceTypeId, filters.insuranceTypeId));

  if (filters.month) {
    // Tag Month is authoritative, matching Dashboard routing:
    //   * deals with paid instalments match the instalment rows' tags
    //     (falling back to the row paid date for legacy untagged rows);
    //   * otherwise the deal header tag wins; only when no tag exists do we
    //     fall back to payment/Won/booking/creation dates.
    const [year, month] = filters.month.split("-").map(Number);
    const nextMonth =
      month === 12
        ? `${year + 1}-01-01`
        : `${year}-${String(month + 1).padStart(2, "0")}-01`;
    const paidRowExists = sql`exists (
      select 1 from public.deal_installments i
      where i.deal_id = ${deals.id}
        and i.deleted_at is null
        and (i.payment_status = 'paid' or coalesce(i.paid_amount, 0) > 0)
    )`;
    const paidRowMatches = sql`exists (
      select 1 from public.deal_installments i
      where i.deal_id = ${deals.id}
        and i.deleted_at is null
        and (i.payment_status = 'paid' or coalesce(i.paid_amount, 0) > 0)
        and (
          (i.tagged_year = ${year} and i.tagged_month = ${month})
          or (
            (i.tagged_year is null or i.tagged_month is null)
            and i.paid_date is not null
            and extract(year from i.paid_date)::int = ${year}
            and extract(month from i.paid_date)::int = ${month}
          )
        )
    )`;
    const headerTagMatches = sql`(${deals.taggedYear} = ${year} and ${deals.taggedMonth} = ${month})`;
    const headerTagMissing = sql`(${deals.taggedYear} is null or ${deals.taggedMonth} is null)`;
    const fallbackMonth = sql`coalesce(${deals.paymentReceiveDate}, ${deals.wonDate}, ${deals.dealDate}, (${deals.createdAt} at time zone 'Asia/Karachi')::date)`;
    const fallbackMatches = sql`(${fallbackMonth} >= ${`${filters.month}-01`}::date and ${fallbackMonth} < ${nextMonth}::date)`;
    parts.push(
      sql`(
        (${paidRowExists} and ${paidRowMatches})
        or (
          not (${paidRowExists})
          and (${headerTagMatches} or (${headerTagMissing} and ${fallbackMatches}))
        )
      )`,
    );
  }

  if (filters.q) {
    const pattern = `%${filters.q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
    const match = or(
      ilike(deals.dealNumber, pattern),
      ilike(clients.companyName, pattern),
      ilike(clients.fullName, pattern),
      ilike(insuranceCompanies.name, pattern),
    );
    if (match) parts.push(match);
  }

  return parts.length > 0 ? and(...parts) : undefined;
}

function dealOrderBy(sort: DealSortKey, direction: SortDirection): SQL[] {
  const order = direction === "asc" ? asc : desc;
  if (sort === "clientName") {
    return [order(sql`coalesce(${clients.companyName}, ${clients.fullName})`), desc(deals.id)];
  }
  if (sort === "grossPremium") return [order(deals.grossPremium), desc(deals.id)];
  if (sort === "taggedPremium") return [order(deals.taggedPremium), desc(deals.id)];
  return [order(deals.createdAt), desc(deals.id)];
}

/**
 * Fetches paginated active deals using explicit column projections, SQL JOINs,
 * keyset cursor pagination, and a server-side COUNT(*).
 *
 * `filters` / `sort` are applied in SQL so search, paging and the footer count
 * describe the same set of rows (the toolbar used to filter only the page it
 * had already received).
 */
export async function getPaginatedDeals(
  scope: ServerVisibilityScope,
  options: {
    limit?: number;
    cursor?: KeysetCursor;
    offset?: number;
    filters?: DealListFilters;
    sort?: DealSortKey;
    direction?: SortDirection;
  } = {},
) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 1000);
  const offset = Math.max(options.offset ?? 0, 0);
  const baseWhere = buildDealScopeWhere(scope);
  const filterWhere = options.filters ? buildDealFilterWhere(options.filters) : undefined;
  const listWhere = baseWhere && filterWhere ? and(baseWhere, filterWhere) : (baseWhere ?? filterWhere);

  const cursorWhere = options.cursor
    ? or(
        lt(deals.createdAt, options.cursor.createdAt),
        and(eq(deals.createdAt, options.cursor.createdAt), lt(deals.id, options.cursor.id)),
      )
    : undefined;

  const combinedWhere =
    listWhere && cursorWhere ? and(listWhere, cursorWhere) : (listWhere ?? cursorWhere);

  const [rows, totalResult] = await Promise.all([
    db
      .select({
        id: deals.id,
        dealNumber: deals.dealNumber,
        dealType: deals.dealType,
        policyMode: deals.policyMode,
        policyType: deals.policyType,
        policyNumber: deals.policyNumber,
        coverNoteNumber: deals.coverNoteNumber,
        clientId: deals.clientId,
        clientCompanyName: clients.companyName,
        clientFullName: clients.fullName,
        stageId: deals.stageId,
        stageName: dealStages.name,
        sourceName: leadSources.name,
        companyId: deals.insuranceCompanyId,
        companyName: insuranceCompanies.name,
        insuranceTypeId: deals.insuranceTypeId,
        insuranceTypeName: insuranceTypes.name,
        assignedDoId: deals.assignedDoId,
        doFullName: profiles.fullName,
        doEmail: profiles.email,
        teamName: teams.name,
        city: deals.city,
        dealDate: deals.dealDate,
        wonDate: deals.wonDate,
        policyStartDate: deals.policyStartDate,
        policyEndDate: deals.policyEndDate,
        renewalDate: deals.renewalDate,
        grossPremium: deals.grossPremium,
        netPremium: deals.netPremium,
        underwrittenPremium: deals.underwrittenPremium,
        loading: deals.loading,
        basePercentage: deals.basePercentage,
        taggedPremiumPercentage: deals.taggedPremiumPercentage,
        taggedPremium: deals.taggedPremium,
        commissionPercentage: deals.commissionPercentage,
        commissionBeforeTax: deals.commissionBeforeTax,
        commissionTax: deals.commissionTax,
        commissionAfterTax: deals.commissionAfterTax,
        marketingBudgetPercentage: deals.marketingBudgetPercentage,
        marketingBeforeTax: deals.marketingBeforeTax,
        marketingTax: deals.marketingTax,
        marketingAfterTax: deals.marketingAfterTax,
        b2bCommissionType: deals.b2bCommissionType,
        b2bCommission: deals.b2bCommission,
        b2bTakerName: deals.b2bTakerName,
        totalIncome: deals.totalIncome,
        incomePercentage: deals.incomePercentage,
        paymentDestination: deals.paymentDestination,
        paymentSchedule: deals.paymentSchedule,
        paymentMode: deals.paymentMode,
        paymentReceiveDate: deals.paymentReceiveDate,
        transactionReference: deals.transactionReference,
        paymentRemarks: deals.paymentRemarks,
        lostReason: deals.lostReason,
        notes: deals.notes,
        createdAt: deals.createdAt,
      })
      .from(deals)
      .leftJoin(clients, eq(deals.clientId, clients.id))
      .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
      .leftJoin(leadSources, eq(deals.sourceId, leadSources.id))
      .leftJoin(insuranceCompanies, eq(deals.insuranceCompanyId, insuranceCompanies.id))
      .leftJoin(insuranceTypes, eq(deals.insuranceTypeId, insuranceTypes.id))
      .leftJoin(profiles, eq(deals.assignedDoId, profiles.id))
      .leftJoin(teams, eq(deals.teamId, teams.id))
      .where(combinedWhere)
      .orderBy(...dealOrderBy(options.sort ?? "createdAt", options.direction ?? "desc"))
      .limit(limit + 1)
      .offset(offset),
    db
      .select({ total: count() })
      .from(deals)
      .leftJoin(clients, eq(deals.clientId, clients.id))
      .leftJoin(insuranceCompanies, eq(deals.insuranceCompanyId, insuranceCompanies.id))
      .where(listWhere),
  ]);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows.at(-1);
  const pageDealIds = pageRows.map((d) => d.id);
  const [ratios, pageInstallments] = await Promise.all([
    getDealPlanRatios(pageDealIds),
    pageDealIds.length > 0
      ? db
          .select({
            id: dealInstallments.id,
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
          .where(inArray(dealInstallments.dealId, pageDealIds))
      : Promise.resolve([]),
  ]);

  const instByDeal = new Map<string, (typeof pageInstallments)[number][]>();
  for (const inst of pageInstallments) {
    const list = instByDeal.get(inst.dealId) ?? [];
    list.push(inst);
    instByDeal.set(inst.dealId, list);
  }
  const MONTH_LABELS = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];

  return {
    items: pageRows.flatMap((d) => {
      const base = {
        rowKey: d.id,
        id: d.id,
        dealNumber: d.dealNumber,
        subLeadLabel: null as string | null,
        subLeadMonth: null as string | null,
        dealType: d.dealType,
        policyMode: d.policyMode,
        policyType: d.policyType,
        policyNumber: d.policyNumber,
        coverNoteNumber: d.coverNoteNumber,
        clientId: d.clientId,
        clientName: d.clientCompanyName || d.clientFullName || "—",
        stageId: d.stageId,
        stageName: d.stageName ?? "—",
        sourceName: d.sourceName ?? "—",
        companyId: d.companyId,
        companyName: d.companyName ?? "—",
        insuranceTypeId: d.insuranceTypeId,
        insuranceTypeName: d.insuranceTypeName ?? "—",
        assignedDoId: d.assignedDoId,
        doName: d.doFullName || d.doEmail || "—",
        teamName: d.teamName ?? "—",
        city: d.city,
        dealDate: d.dealDate ? String(d.dealDate) : null,
        wonDate: d.wonDate ? String(d.wonDate) : null,
        policyStartDate: d.policyStartDate ? String(d.policyStartDate) : null,
        policyEndDate: d.policyEndDate ? String(d.policyEndDate) : null,
        renewalDate: d.renewalDate ? String(d.renewalDate) : null,
        grossPremium: d.grossPremium,
        netPremium: d.netPremium,
        underwrittenPremium: d.underwrittenPremium,
        loading: d.loading,
        basePercentage: d.basePercentage,
        taggedPremiumPercentage: d.taggedPremiumPercentage,
        taggedPremium: new Decimal(d.taggedPremium ?? 0)
          .times(ratios.get(d.id) ?? new Decimal(1))
          .toFixed(2),
        commissionPercentage: d.commissionPercentage,
        commissionBeforeTax: d.commissionBeforeTax,
        commissionTax: d.commissionTax,
        commissionAfterTax: d.commissionAfterTax,
        marketingBudgetPercentage: d.marketingBudgetPercentage,
        marketingBeforeTax: d.marketingBeforeTax,
        marketingTax: d.marketingTax,
        marketingAfterTax: d.marketingAfterTax,
        b2bCommissionType: d.b2bCommissionType,
        b2bCommission: d.b2bCommission,
        b2bTakerName: d.b2bTakerName,
        totalIncome: new Decimal(d.totalIncome ?? 0)
          .times(ratios.get(d.id) ?? new Decimal(1))
          .toFixed(2),
        incomePercentage: d.incomePercentage,
        paymentDestination: d.paymentDestination,
        paymentSchedule: d.paymentSchedule,
        paymentMode: d.paymentMode,
        paymentReceiveDate: d.paymentReceiveDate ? String(d.paymentReceiveDate) : null,
        transactionReference: d.transactionReference,
        paymentRemarks: d.paymentRemarks,
        lostReason: d.lostReason,
        notes: d.notes,
        createdAt: d.createdAt.toISOString(),
      };

      const dealInsts = instByDeal.get(d.id) ?? [];
      if (dealInsts.length === 0) return [base];

      const slices = projectPaidInstallmentSlices(dealInsts);
      if (slices.length === 0) {
        return [{ ...base, taggedPremium: "0.00", totalIncome: "0.00" }];
      }

      return slices.map((slice) => ({
        ...base,
        rowKey: `${d.id}:${slice.installment.id}`,
        subLeadLabel: slice.totalInstallments > 1 ? slice.label : null,
        subLeadMonth:
          slice.totalInstallments > 1 && slice.taggedMonth && slice.taggedYear
            ? `${MONTH_LABELS[slice.taggedMonth - 1]} ${slice.taggedYear}`
            : null,
        grossPremium: new Decimal(d.grossPremium ?? 0).times(slice.ratio).toFixed(2),
        netPremium: new Decimal(d.netPremium ?? 0).times(slice.ratio).toFixed(2),
        taggedPremium: new Decimal(d.taggedPremium ?? 0).times(slice.ratio).toFixed(2),
        totalIncome: new Decimal(d.totalIncome ?? 0).times(slice.ratio).toFixed(2),
        paymentReceiveDate: slice.effectiveDateIso ?? base.paymentReceiveDate,
      }));
    }),
    totalCount: Number(totalResult[0]?.total ?? 0),
    nextCursor:
      hasMore && lastRow ? { createdAt: lastRow.createdAt.toISOString(), id: lastRow.id } : null,
  };
}
