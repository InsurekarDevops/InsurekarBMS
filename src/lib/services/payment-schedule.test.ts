import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  allocateNetPremium,
  deriveTaggedPeriod,
  generatePaymentSchedule,
  normalizeScheduleType,
  splitEvenly,
  validatePlanTotal,
} from "./payment-schedule.service";

describe("payment-schedule.service", () => {
  it("normalizes Annual and Half-Yearly aliases", () => {
    expect(normalizeScheduleType("Annual")).toBe("Annually");
    expect(normalizeScheduleType("Half-Yearly")).toBe("Bi-Annually");
    expect(normalizeScheduleType("Quarterly")).toBe("Quarterly");
  });

  it("generates 4 quarterly periods with remainder on last", () => {
    const plan = generatePaymentSchedule({
      scheduleType: "Quarterly",
      policyStartDate: "2026-12-05",
      totalAmount: "100000.01",
    });
    expect(plan).toHaveLength(4);
    expect(plan.map((p) => p.label)).toEqual([
      "1st Quarter",
      "2nd Quarter",
      "3rd Quarter",
      "4th Quarter",
    ]);
    expect(plan[3].amount).toBe("25000.01");
  });

  it("generates 2 bi-annual periods for Half-Yearly alias", () => {
    const plan = generatePaymentSchedule({
      scheduleType: "Half-Yearly",
      policyStartDate: "2026-12-05",
      totalAmount: "50000",
    });
    expect(plan).toHaveLength(2);
    expect(plan.map((p) => p.label)).toEqual(["1st Half", "2nd Half"]);
  });

  it("derives taggedMonth and taggedYear from paidDate", () => {
    expect(deriveTaggedPeriod("2026-03-15")).toEqual({
      taggedMonth: 3,
      taggedYear: 2026,
    });
    expect(deriveTaggedPeriod(null)).toEqual({
      taggedMonth: null,
      taggedYear: null,
    });
  });
});

describe("allocateNetPremium", () => {
  it("splits net premium pro-rata to gross amounts and sums exactly", () => {
    const shares = allocateNetPremium(["245000.00", "245000.00", "330000.00"], "750000");
    const total = shares.reduce((sum, s) => sum + Number(s), 0);
    expect(shares).toHaveLength(3);
    expect(Number(total.toFixed(2))).toBe(750000);
    expect(Number(shares[2])).toBeGreaterThan(Number(shares[0]));
  });

  it("keeps the remainder on the last row instead of losing paisa", () => {
    const shares = allocateNetPremium(["100.00", "100.00", "100.00"], "100");
    expect(shares.reduce((sum, s) => sum + Number(s), 0)).toBeCloseTo(100, 2);
  });

  it("returns zeros when there is nothing to allocate", () => {
    expect(allocateNetPremium(["0.00", "0.00"], "750000")).toEqual(["0.00", "0.00"]);
    expect(allocateNetPremium(["100.00"], "0")).toEqual(["0.00"]);
    expect(allocateNetPremium([], "750000")).toEqual([]);
  });
});

describe("validatePlanTotal", () => {
  it("accepts a plan that matches the gross premium", () => {
    expect(validatePlanTotal(["410000.00", "410000.00"], "820000")).toMatchObject({
      valid: true,
      total: "820000.00",
      difference: "0.00",
    });
  });

  it("tolerates one paisa of rounding", () => {
    expect(validatePlanTotal(["819999.99"], "820000").valid).toBe(true);
  });

  it("rejects a net-based plan against a gross premium", () => {
    const result = validatePlanTotal(["24500.00"], "820000");
    expect(result.valid).toBe(false);
    expect(result.difference).toBe("-795500.00");
  });
});

describe("splitEvenly", () => {
  it("splits the underwritten premium into equal periods", () => {
    expect(splitEvenly("400000", 4)).toEqual([
      "100000.00",
      "100000.00",
      "100000.00",
      "100000.00",
    ]);
    expect(splitEvenly("300000", 2)).toEqual(["150000.00", "150000.00"]);
  });

  it("keeps the remainder on the last period", () => {
    const shares = splitEvenly("100.01", 4);
    expect(shares.reduce((sum, s) => sum + Number(s), 0)).toBeCloseTo(100.01, 2);
    expect(shares[3]).toBe("25.01");
  });

  it("returns nothing for zero periods", () => {
    expect(splitEvenly("1000", 0)).toEqual([]);
  });
});
