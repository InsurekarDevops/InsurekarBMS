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
  profiles,
} from "@/db/schema";
import { planCollectedRatio } from "@/lib/installments";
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
    // Deal Date is the booking month the user picks at deal creation; older
    // rows without one fall back to their creation date in Karachi (UTC+5).
    const [year, month] = filters.month.split("-").map(Number);
    const nextMonth =
      month === 12
        ? `${year + 1}-01-01`
        : `${year}-${String(month + 1).padStart(2, "0")}-01`;
    const dealMonth = sql`coalesce(${deals.dealDate}, (${deals.createdAt} at time zone 'Asia/Karachi')::date)`;
    parts.push(
      sql`${dealMonth} >= ${`${filters.month}-01`}::date`,
      sql`${dealMonth} < ${nextMonth}::date`,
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
        clientId: deals.clientId,
        clientCompanyName: clients.companyName,
        clientFullName: clients.fullName,
        stageId: deals.stageId,
        stageName: dealStages.name,
        companyId: deals.insuranceCompanyId,
        companyName: insuranceCompanies.name,
        insuranceTypeId: deals.insuranceTypeId,
        insuranceTypeName: insuranceTypes.name,
        assignedDoId: deals.assignedDoId,
        doFullName: profiles.fullName,
        doEmail: profiles.email,
        grossPremium: deals.grossPremium,
        taggedPremium: deals.taggedPremium,
        createdAt: deals.createdAt,
      })
      .from(deals)
      .leftJoin(clients, eq(deals.clientId, clients.id))
      .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
      .leftJoin(insuranceCompanies, eq(deals.insuranceCompanyId, insuranceCompanies.id))
      .leftJoin(insuranceTypes, eq(deals.insuranceTypeId, insuranceTypes.id))
      .leftJoin(profiles, eq(deals.assignedDoId, profiles.id))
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
  const ratios = await getDealPlanRatios(pageRows.map((d) => d.id));

  return {
    items: pageRows.map((d) => ({
      id: d.id,
      dealNumber: d.dealNumber,
      dealType: d.dealType,
      clientId: d.clientId,
      clientName: d.clientCompanyName || d.clientFullName || "—",
      stageId: d.stageId,
      stageName: d.stageName ?? "—",
      companyId: d.companyId,
      companyName: d.companyName ?? "—",
      insuranceTypeId: d.insuranceTypeId,
      insuranceTypeName: d.insuranceTypeName ?? "—",
      assignedDoId: d.assignedDoId,
      doName: d.doFullName || d.doEmail || "—",
      grossPremium: d.grossPremium,
      taggedPremium: new Decimal(d.taggedPremium ?? 0)
        .times(ratios.get(d.id) ?? new Decimal(1))
        .toFixed(2),
      createdAt: d.createdAt.toISOString(),
    })),
    totalCount: Number(totalResult[0]?.total ?? 0),
    nextCursor:
      hasMore && lastRow ? { createdAt: lastRow.createdAt.toISOString(), id: lastRow.id } : null,
  };
}
