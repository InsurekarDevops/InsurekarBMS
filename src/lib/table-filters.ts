/**
 * List filter parsing.
 *
 * The Deals and Clients screens used to filter the 50 rows the server had
 * already sent, so a search only ever looked at the current page. These helpers
 * turn the URL (`?q=&client=&sort=&dir=…`) into query options, which makes
 * search, filters, sorting *and* the footer count agree with each other — and
 * keeps the state shareable / back-button friendly.
 */

export type SortDirection = "asc" | "desc";

export type QueryParams = Record<string, string | string[] | undefined>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** First value of a possibly-repeated search param. */
export function paramValue(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw ?? "").trim();
}

/** Accepts a UUID or returns "" (an arbitrary string must never reach SQL). */
export function uuidParam(value: string | string[] | undefined): string {
  const raw = paramValue(value);
  return UUID_RE.test(raw) ? raw : "";
}

/** Free-text search: trimmed, capped, and used as a `LIKE` pattern. */
export function searchParam(value: string | string[] | undefined): string {
  return paramValue(value).slice(0, 100);
}

export const DEAL_SORT_KEYS = [
  "createdAt",
  "clientName",
  "grossPremium",
  "taggedPremium",
] as const;
export type DealSortKey = (typeof DEAL_SORT_KEYS)[number];

export interface DealListFilters {
  q: string;
  clientId: string;
  companyId: string;
  stageId: string;
  doId: string;
  /** Product / insurance type selected from `insurance_types`. */
  insuranceTypeId: string;
  /** `yyyy-MM` (created month, Karachi time). */
  month: string;
}

export function parseDealListParams(params: QueryParams): {
  filters: DealListFilters;
  sort: DealSortKey;
  direction: SortDirection;
} {
  const month = paramValue(params.month);
  const sort = paramValue(params.sort) as DealSortKey;
  return {
    filters: {
      q: searchParam(params.q),
      clientId: uuidParam(params.client),
      companyId: uuidParam(params.company),
      stageId: uuidParam(params.stage),
      doId: uuidParam(params.do),
      insuranceTypeId: uuidParam(params.product),
      month: MONTH_RE.test(month) ? month : "",
    },
    sort: DEAL_SORT_KEYS.includes(sort) ? sort : "createdAt",
    direction: paramValue(params.dir) === "asc" ? "asc" : "desc",
  };
}

export type ClientSortKey = "name" | "createdAt";
export type ClientTypeFilter = "" | "corporate" | "individual";

export function parseClientListParams(params: QueryParams): {
  q: string;
  clientType: ClientTypeFilter;
  sort: ClientSortKey;
  direction: SortDirection;
} {
  const type = paramValue(params.type);
  const sort = paramValue(params.sort) as ClientSortKey;
  return {
    q: searchParam(params.q),
    clientType: type === "corporate" || type === "individual" ? type : "",
    sort: sort === "name" || sort === "createdAt" ? sort : "createdAt",
    direction: paramValue(params.dir) === "asc" ? "asc" : "desc",
  };
}

/** True when any filter is set — used for empty-state wording. */
export function hasDealFilters(filters: DealListFilters): boolean {
  return Boolean(
    filters.q ||
      filters.clientId ||
      filters.companyId ||
      filters.stageId ||
      filters.doId ||
      filters.insuranceTypeId ||
      filters.month,
  );
}

/**
 * Builds the next URL for a list control: sets/removes one value and always
 * returns to page 1, so a filter change can never land on an empty page 7.
 */
export function nextListHref(
  pathname: string,
  current: URLSearchParams,
  updates: Record<string, string>,
  defaults: Record<string, string> = {},
): string {
  const params = new URLSearchParams(current.toString());
  for (const [key, value] of Object.entries(updates)) {
    const fallback = defaults[key] ?? "";
    if (!value || value === fallback) params.delete(key);
    else params.set(key, value);
  }
  params.delete("page");
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
