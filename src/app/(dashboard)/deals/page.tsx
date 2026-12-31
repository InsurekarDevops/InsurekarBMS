import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  dealStages,
  deals,
  insuranceCompanies,
  insuranceTypes,
  profiles,
  travelPostingRows,
  travelPostingTransfers,
  travelPostings,
} from "@/db/schema";
import { buildDealScopeWhere, getPaginatedDeals } from "@/db/queries/deals.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { parsePagination } from "@/lib/pagination";
import { parseDealListParams } from "@/lib/table-filters";
import { toDateInput } from "@/lib/format";
import { TablePagination } from "@/components/shared/TablePagination";
import { DealsClient } from "@/components/deals/DealsClient";

export const dynamic = "force-dynamic";

export default async function DealsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const scope = await getServerVisibilityScope();
  const params = await searchParams;
  const { page, pageSize, offset } = parsePagination(params);
  const { filters, sort, direction } = parseDealListParams(params);

  const [dealsPage, clientRows, companyRows, typeRows, stageRows, profileRows] =
    await Promise.all([
    getPaginatedDeals(scope, {
      limit: pageSize,
      offset,
      filters,
      sort,
      direction,
    }),
    db
      .select({
        id: clients.id,
        companyName: clients.companyName,
        fullName: clients.fullName,
        phone: clients.phone,
      })
      .from(clients)
      .where(isNull(clients.deletedAt)),
    db
      .select({ id: insuranceCompanies.id, name: insuranceCompanies.name })
      .from(insuranceCompanies),
    db
      .select({ id: insuranceTypes.id, name: insuranceTypes.name })
      .from(insuranceTypes)
      .orderBy(asc(insuranceTypes.name)),
    db.select({ id: dealStages.id, name: dealStages.name }).from(dealStages),
    scope.all
      ? db
          .select({
            id: profiles.id,
            fullName: profiles.fullName,
            email: profiles.email,
          })
          .from(profiles)
          .orderBy(asc(profiles.fullName))
      : scope.role === "team_lead"
        ? db
            .select({
              id: profiles.id,
              fullName: profiles.fullName,
              email: profiles.email,
            })
            .from(profiles)
            .where(
              scope.ledTeamIds.length > 0
                ? or(eq(profiles.id, scope.profileId), inArray(profiles.teamId, scope.ledTeamIds))
                : eq(profiles.id, scope.profileId),
            )
            .orderBy(asc(profiles.fullName))
        : db
            .select({
              id: profiles.id,
              fullName: profiles.fullName,
              email: profiles.email,
            })
            .from(profiles)
            .where(eq(profiles.id, scope.profileId))
            .orderBy(asc(profiles.fullName)),
  ]);

  const scopeWhere = buildDealScopeWhere(scope);
  const travelPostingRaw = await db
    .select({
      id: travelPostings.id,
      dealId: deals.id,
      dealNumber: deals.dealNumber,
      clientName: sql<string>`coalesce(${clients.companyName}, ${clients.fullName}, 'Unnamed')`,
      insurerName: sql<string>`coalesce(${insuranceCompanies.name}, '—')`,
      stageName: sql<string>`coalesce(${dealStages.name}, '—')`,
      totalPolicyAmount: travelPostings.totalPolicyAmount,
      totalPostingAmount: travelPostings.totalPostingAmount,
      createdAt: travelPostings.createdAt,
    })
    .from(travelPostings)
    .innerJoin(deals, eq(travelPostings.dealId, deals.id))
    .leftJoin(clients, eq(deals.clientId, clients.id))
    .leftJoin(insuranceCompanies, eq(deals.insuranceCompanyId, insuranceCompanies.id))
    .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
    .where(scopeWhere ? and(scopeWhere, isNull(deals.deletedAt)) : isNull(deals.deletedAt))
    .orderBy(desc(travelPostings.createdAt));

  const postingIds = travelPostingRaw.map((p) => p.id);
  const [policyCounts, transferCounts] =
    postingIds.length > 0
      ? await Promise.all([
          db
            .select({
              postingId: travelPostingRows.postingId,
              cnt: sql<number>`count(*)::int`,
            })
            .from(travelPostingRows)
            .where(inArray(travelPostingRows.postingId, postingIds))
            .groupBy(travelPostingRows.postingId),
          db
            .select({
              postingId: travelPostingTransfers.postingId,
              cnt: sql<number>`count(*)::int`,
            })
            .from(travelPostingTransfers)
            .where(inArray(travelPostingTransfers.postingId, postingIds))
            .groupBy(travelPostingTransfers.postingId),
        ])
      : [[], []];

  const policyCountMap = new Map(policyCounts.map((r) => [r.postingId, r.cnt]));
  const transferCountMap = new Map(transferCounts.map((r) => [r.postingId, r.cnt]));

  const consolidatedTravelPostings = travelPostingRaw.map((p) => ({
    id: p.id,
    dealId: p.dealId,
    dealNumber: p.dealNumber,
    clientName: p.clientName,
    insurerName: p.insurerName,
    stageName: p.stageName,
    totalPolicyAmount: String(p.totalPolicyAmount ?? "0"),
    totalPostingAmount: String(p.totalPostingAmount ?? "0"),
    policyCount: policyCountMap.get(p.id) ?? 0,
    transferCount: transferCountMap.get(p.id) ?? 0,
    createdAt: toDateInput(p.createdAt),
  }));

  return (
    <DealsClient
      deals={dealsPage.items}
      travelPostings={consolidatedTravelPostings}
      totalCount={dealsPage.totalCount}
      initialFilters={filters}
      sort={sort}
      direction={direction}
      clientOptions={clientRows.map((c) => ({
        value: c.id,
        label: c.companyName || c.fullName || "Unnamed",
        sublabel: c.phone ?? undefined,
      }))}
      companyOptions={companyRows.map((c) => ({ value: c.id, label: c.name }))}
      productOptions={typeRows.map((t) => ({ value: t.id, label: t.name }))}
      stageOptions={stageRows.map((s) => ({ value: s.id, label: s.name }))}
      doOptions={profileRows.map((p) => ({
        value: p.id,
        label: p.fullName || p.email,
        sublabel: p.email,
      }))}
      pagination={
        <TablePagination
          key="pagination"
          total={dealsPage.totalCount}
          page={page}
          pageSize={pageSize}
          unit="deals"
        />
      }
    />
  );
}
