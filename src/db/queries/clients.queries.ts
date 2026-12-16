import "server-only";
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
import { clients } from "@/db/schema";
import type { ServerVisibilityScope } from "@/lib/rbac";
import type { ClientSortKey, ClientTypeFilter, SortDirection } from "@/lib/table-filters";
import type { KeysetCursor } from "./deals.queries";

export function buildClientScopeWhere(scope: ServerVisibilityScope): SQL | undefined {
  const notDeleted = isNull(clients.deletedAt);
  if (scope.all) return notDeleted;

  const accessFilter =
    scope.role === "team_lead"
      ? scope.ledTeamIds.length > 0
        ? or(
            inArray(clients.teamId, scope.ledTeamIds),
            eq(clients.teamLeadId, scope.profileId),
            eq(clients.doId, scope.profileId),
          )
        : or(eq(clients.teamLeadId, scope.profileId), eq(clients.doId, scope.profileId))
      : or(eq(clients.doId, scope.profileId), eq(clients.createdBy, scope.profileId));

  return and(notDeleted, accessFilter);
}

/**
 * Fetches paginated active clients with explicit column projections,
 * keyset cursor pagination, and server-side COUNT(*).
 *
 * Search and the Corporate/Individual tab are applied in SQL (they used to
 * filter only the rows already on screen), and the tab counts come back for the
 * whole match rather than the current page.
 */
export async function getPaginatedClients(
  scope: ServerVisibilityScope,
  options: {
    limit?: number;
    cursor?: KeysetCursor;
    offset?: number;
    q?: string;
    clientType?: ClientTypeFilter;
    sort?: ClientSortKey;
    direction?: SortDirection;
  } = {},
) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 1000);
  const offset = Math.max(options.offset ?? 0, 0);
  const baseWhere = buildClientScopeWhere(scope);

  const searchWhere = options.q
    ? or(
        ilike(clients.companyName, `%${options.q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`),
        ilike(clients.fullName, `%${options.q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`),
        ilike(clients.phone, `%${options.q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`),
        ilike(clients.cnic, `%${options.q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`),
        ilike(clients.email, `%${options.q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`),
      )
    : undefined;

  // Scope + search, before the type tab narrows it further: the tab counts must
  // not collapse to the tab you are already looking at.
  const searchWhereCombined =
    baseWhere && searchWhere ? and(baseWhere, searchWhere) : (baseWhere ?? searchWhere);
  const typeWhere =
    options.clientType === "corporate" || options.clientType === "individual"
      ? eq(clients.clientType, options.clientType)
      : undefined;
  const listWhere =
    searchWhereCombined && typeWhere
      ? and(searchWhereCombined, typeWhere)
      : (searchWhereCombined ?? typeWhere);

  const cursorWhere = options.cursor
    ? or(
        lt(clients.createdAt, options.cursor.createdAt),
        and(eq(clients.createdAt, options.cursor.createdAt), lt(clients.id, options.cursor.id)),
      )
    : undefined;

  const combinedWhere =
    listWhere && cursorWhere ? and(listWhere, cursorWhere) : (listWhere ?? cursorWhere);

  const order =
    options.sort === "name"
      ? [
          options.direction === "asc"
            ? asc(sql`coalesce(${clients.companyName}, ${clients.fullName})`)
            : desc(sql`coalesce(${clients.companyName}, ${clients.fullName})`),
          desc(clients.id),
        ]
      : [
          options.direction === "asc" ? asc(clients.createdAt) : desc(clients.createdAt),
          desc(clients.id),
        ];

  const [rows, totalResult, typeResult] = await Promise.all([
    db
      .select({
        id: clients.id,
        clientType: clients.clientType,
        companyName: clients.companyName,
        fullName: clients.fullName,
        phone: clients.phone,
        email: clients.email,
        cnic: clients.cnic,
        ntn: clients.ntn,
        industry: clients.industry,
        address: clients.address,
        notes: clients.notes,
        pocName: clients.pocName,
        pocNumber: clients.pocNumber,
        pocEmail: clients.pocEmail,
        pocDesignation: clients.pocDesignation,
        pocDepartment: clients.pocDepartment,
        pocAddress: clients.pocAddress,
        city: clients.city,
        renewalDate: clients.renewalDate,
        createdAt: clients.createdAt,
      })
      .from(clients)
      .where(combinedWhere)
      .orderBy(...order)
      .limit(limit + 1)
      .offset(offset),
    db.select({ total: count() }).from(clients).where(listWhere),
    db
      .select({
        corporate: sql<number>`count(*) filter (where ${clients.clientType} = 'corporate')`,
        individual: sql<number>`count(*) filter (where ${clients.clientType} = 'individual')`,
      })
      .from(clients)
      .where(searchWhereCombined),
  ]);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows.at(-1);

  return {
    items: pageRows.map((c) => ({
      id: c.id,
      clientType: c.clientType,
      companyName: c.companyName,
      fullName: c.fullName,
      phone: c.phone,
      email: c.email,
      cnic: c.cnic,
      ntn: c.ntn,
      industry: c.industry,
      address: c.address,
      notes: c.notes,
      pocName: c.pocName,
      pocNumber: c.pocNumber,
      pocEmail: c.pocEmail,
      pocDesignation: c.pocDesignation,
      pocDepartment: c.pocDepartment,
      pocAddress: c.pocAddress,
      city: c.city,
      renewalDate: c.renewalDate,
      createdAt: c.createdAt.toISOString(),
    })),
    totalCount: Number(totalResult[0]?.total ?? 0),
    typeCounts: {
      corporate: Number(typeResult[0]?.corporate ?? 0),
      individual: Number(typeResult[0]?.individual ?? 0),
    },
    nextCursor:
      hasMore && lastRow ? { createdAt: lastRow.createdAt.toISOString(), id: lastRow.id } : null,
  };
}
