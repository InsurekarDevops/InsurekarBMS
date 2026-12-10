/**
 * Shared pagination contract for every long server-rendered table.
 *
 * Pages read `?page=` and `?size=` from the URL, hand them to the query, and
 * render `<TablePagination />` with the returned `total`. Keeping the parsing
 * here means the query layer and the UI can never disagree about what page 3
 * of 100 rows means.
 */

export const PAGE_SIZES = [50, 100, 500, 1000] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 50;

/** Hard ceiling so a hand-edited `?size=1000000` cannot dump the whole table. */
const MAX_PAGE_SIZE = 1000;
const MAX_PAGE = 10_000;

export interface PaginationParams {
  page: number;
  pageSize: number;
  offset: number;
}

type SearchParamsLike = Record<string, string | string[] | undefined> | undefined;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parsePagination(
  searchParams: SearchParamsLike,
  fallbackSize: number = DEFAULT_PAGE_SIZE,
): PaginationParams {
  const rawSize = Number(first(searchParams?.size));
  const pageSize = (PAGE_SIZES as readonly number[]).includes(rawSize)
    ? rawSize
    : Math.min(Math.max(Math.trunc(fallbackSize) || DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);

  const rawPage = Number(first(searchParams?.page));
  const page =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(Math.trunc(rawPage), MAX_PAGE) : 1;

  return { page, pageSize, offset: (page - 1) * pageSize };
}

/** Values the query layer needs; accept a page/size pair or nothing. */
export interface PageWindow {
  limit: number;
  offset: number;
}

export function resolveWindow(params?: { page?: number; pageSize?: number }): PageWindow {
  const pageSize = Math.min(
    Math.max(Math.trunc(params?.pageSize ?? DEFAULT_PAGE_SIZE), 1),
    MAX_PAGE_SIZE,
  );
  const page = Math.max(Math.trunc(params?.page ?? 1), 1);
  return { limit: pageSize, offset: (page - 1) * pageSize };
}

export interface PaginationMeta {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  /** 1-based index of the first visible row (0 when empty). */
  start: number;
  /** 1-based index of the last visible row (0 when empty). */
  end: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function paginationMeta(total: number, params: PaginationParams): PaginationMeta {
  const safeTotal = Math.max(0, Math.trunc(total));
  const totalPages = Math.max(1, Math.ceil(safeTotal / params.pageSize));
  const page = Math.min(Math.max(params.page, 1), totalPages);
  const start = safeTotal === 0 ? 0 : (page - 1) * params.pageSize + 1;
  const end = Math.min(page * params.pageSize, safeTotal);
  return {
    total: safeTotal,
    page,
    pageSize: params.pageSize,
    totalPages,
    start,
    end,
    hasPrev: page > 1,
    hasNext: page < totalPages,
  };
}
