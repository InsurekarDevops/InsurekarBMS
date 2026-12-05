import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  deriveTaggedPeriod,
  generatePaymentSchedule,
  normalizeScheduleType,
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
