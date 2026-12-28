import { asc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { clients, dealStages, insuranceCompanies, insuranceTypes, profiles } from "@/db/schema";
import { getPaginatedDeals } from "@/db/queries/deals.queries";
import { getServerVisibilityScope } from "@/lib/rbac";
import { parsePagination } from "@/lib/pagination";
import { parseDealListParams } from "@/lib/table-filters";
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

  return (
    <DealsClient
      deals={dealsPage.items}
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
