import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SIZE, paginationMeta, parsePagination } from "./pagination";

describe("parsePagination", () => {
  it("defaults to page 1 with 50 rows", () => {
    expect(parsePagination(undefined)).toEqual({
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      offset: 0,
    });
  });

  it("accepts only the offered page sizes", () => {
    expect(parsePagination({ size: "500" }).pageSize).toBe(500);
    // A hand-edited size must not dump the whole table.
    expect(parsePagination({ size: "100000" }).pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(parsePagination({ size: "7" }).pageSize).toBe(DEFAULT_PAGE_SIZE);
  });

  it("computes the SQL offset and ignores junk values", () => {
    expect(parsePagination({ page: "3", size: "100" }).offset).toBe(200);
    expect(parsePagination({ page: "-4" }).page).toBe(1);
    expect(parsePagination({ page: "abc" }).page).toBe(1);
    expect(parsePagination({ page: ["2"] }).page).toBe(2);
  });
});

describe("paginationMeta", () => {
  it("describes the first page", () => {
    const meta = paginationMeta(320, { page: 1, pageSize: 50, offset: 0 });
    expect(meta).toMatchObject({
      start: 1,
      end: 50,
      totalPages: 7,
      hasPrev: false,
      hasNext: true,
    });
  });

  it("describes a partial last page and clamps out-of-range pages", () => {
    const meta = paginationMeta(320, { page: 7, pageSize: 50, offset: 300 });
    expect(meta).toMatchObject({ start: 301, end: 320, hasNext: false });

    const beyond = paginationMeta(320, { page: 99, pageSize: 50, offset: 4900 });
    expect(beyond.page).toBe(7);
  });

  it("handles an empty result without dividing by zero", () => {
    const meta = paginationMeta(0, { page: 1, pageSize: 50, offset: 0 });
    expect(meta).toMatchObject({ total: 0, start: 0, end: 0, totalPages: 1 });
  });
});
