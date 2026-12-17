import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  computePendingTarget,
  splitYearlyTargetAcrossMonths,
} from "./yearly-target.service";

describe("splitYearlyTargetAcrossMonths", () => {
  it("splits a yearly target into 12 monthly rows for the requested year", () => {
    const rows = splitYearlyTargetAcrossMonths(2026, "1200000");
    expect(rows).toHaveLength(12);
    expect(rows[0]).toEqual({ periodMonth: "2026-01-01", targetAmount: "100000.00" });
    expect(rows[11]).toEqual({ periodMonth: "2026-12-01", targetAmount: "100000.00" });
  });

  it("keeps the full yearly amount exact when the monthly share has paisa", () => {
    const rows = splitYearlyTargetAcrossMonths(2026, "1000000");
    const sum = rows.reduce((acc, row) => acc.plus(row.targetAmount), new Decimal(0));
    expect(sum.toFixed(2)).toBe("1000000.00");
    expect(rows[11].targetAmount).toBe("83333.37");
  });

  it("rejects invalid years and negative/oversized amounts", () => {
    expect(() => splitYearlyTargetAcrossMonths(1999, 1000)).toThrow(/year/i);
    expect(() => splitYearlyTargetAcrossMonths(2026, -1)).toThrow(/non-negative/i);
    expect(() => splitYearlyTargetAcrossMonths(2026, "1000000000000")).toThrow(/too large/i);
  });
});

describe("computePendingTarget", () => {
  it("reports the pending amount and achievement percentage", () => {
    expect(computePendingTarget("100000.00", "40000.00")).toEqual({
      pending: "60000.00",
      percent: 40,
      isPending: true,
    });
  });

  it("never reports a negative pending amount once the target is met", () => {
    expect(computePendingTarget("100000.00", "120000.00")).toEqual({
      pending: "0.00",
      percent: 120,
      isPending: false,
    });
  });

  it("does not flag a pending target when no target is set", () => {
    expect(computePendingTarget("0", "0").isPending).toBe(false);
  });
});
