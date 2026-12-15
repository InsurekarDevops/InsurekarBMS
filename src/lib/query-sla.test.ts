import { describe, expect, it } from "vitest";
import {
  buildQuerySlaIndex,
  computeQueryDueAt,
  resolveQuerySlaHours,
  resolveQuerySlaMap,
  QUERY_SLA_HOURS_BY_PRIORITY,
} from "./query-sla";

describe("buildQuerySlaIndex / resolveQuerySlaHours", () => {
  it("falls back to the built-in targets when no rows exist", () => {
    const index = buildQuerySlaIndex([]);
    expect(resolveQuerySlaMap(index)).toEqual(QUERY_SLA_HOURS_BY_PRIORITY);
    expect(resolveQuerySlaHours(index, "urgent")).toBe(4);
    expect(resolveQuerySlaHours(index, "low")).toBe(120);
  });

  it("uses the global row over the built-in default", () => {
    const index = buildQuerySlaIndex([{ department: null, priority: "high", hours: 12 }]);
    expect(resolveQuerySlaHours(index, "high")).toBe(12);
    expect(resolveQuerySlaHours(index, "high", "accounts")).toBe(12);
  });

  it("prefers a department override over the global row", () => {
    const index = buildQuerySlaIndex([
      { department: null, priority: "high", hours: 24 },
      { department: "accounts", priority: "high", hours: 6 },
    ]);
    expect(resolveQuerySlaHours(index, "high", "accounts")).toBe(6);
    expect(resolveQuerySlaHours(index, "high", "sales")).toBe(24);
  });

  it("ignores invalid rows and unknown priorities", () => {
    const index = buildQuerySlaIndex([
      { department: null, priority: "high", hours: 0 },
      { department: null, priority: "medium", hours: Number.NaN },
      { department: null, priority: "critical", hours: 9 },
    ]);
    expect(index.global).toEqual({});
    expect(resolveQuerySlaHours(index, "high")).toBe(24);
    expect(resolveQuerySlaHours(index, "critical")).toBe(72);
  });

  it("handles a global row after a department row", () => {
    const index = buildQuerySlaIndex([
      { department: "it", priority: "low", hours: 48 },
      { department: null, priority: "low", hours: 96 },
    ]);
    expect(resolveQuerySlaHours(index, "low", "it")).toBe(48);
    expect(resolveQuerySlaHours(index, "low")).toBe(96);
  });
});

describe("computeQueryDueAt", () => {
  it("adds whole hours to the supplied clock", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    expect(computeQueryDueAt(4, from).toISOString()).toBe("2026-01-01T04:00:00.000Z");
    expect(computeQueryDueAt(120, from).toISOString()).toBe("2026-01-06T00:00:00.000Z");
  });
});
