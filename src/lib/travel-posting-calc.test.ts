import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  calculateTravelRowFinancials,
  isTravelPostingMatched,
  roundWholeRupees,
  summarizeTravelRows,
} from "./travel-posting-calc";

describe("calculateTravelRowFinancials", () => {
  it("computes commission, payable own, 45%-payable insurance and derived loading", () => {
    const f = calculateTravelRowFinancials({ premium: "13225", commissionPercentage: "40" });
    expect(f.commissionAmount.toString()).toBe("5290");
    expect(f.payableOwn.toString()).toBe("7935");
    expect(f.loading.toString()).toBe("661.25");
    expect(f.payableInsurance.toString()).toBe("7273.75");
    expect(f.hasPayableOwnOverride).toBe(false);
  });

  it("uses manual payable overrides and derives loading from the difference", () => {
    const f = calculateTravelRowFinancials({
      premium: "13225",
      commissionPercentage: "40",
      payableOwn: "8000",
      payableInsurance: "7300",
    });
    expect(f.payableOwn.toString()).toBe("8000");
    expect(f.loading.toString()).toBe("700");
    expect(f.payableInsurance.toString()).toBe("7300");
  });

  it("derives loading from payable own minus 45%-payable insurance", () => {
    const f = calculateTravelRowFinancials({
      premium: "10000",
      commissionPercentage: "30",
    });
    expect(f.payableOwn.toString()).toBe("7000");
    expect(f.payableInsurance.toString()).toBe("5500");
    expect(f.loading.toString()).toBe("1500");
  });

  it("summarizes the screenshot posting totals", () => {
    const rows = Array.from({ length: 6 }, () => ({
      premium: "13225",
      commissionPercentage: "40",
    }));
    const totals = summarizeTravelRows(rows);
    expect(totals.premium.toString()).toBe("79350");
    expect(totals.commissionAmount.toString()).toBe("31740");
    expect(totals.payableOwn.toString()).toBe("47610");
    expect(totals.loading.toString()).toBe("3967.5");
    expect(totals.payableInsurance.toString()).toBe("43642.5");
  });

  it("clamps negative inputs to zero", () => {
    const f = calculateTravelRowFinancials({ premium: "-5", commissionPercentage: "10" });
    expect(f.premium.toString()).toBe("0");
    expect(f.payableOwn.toString()).toBe("0");
  });
});

describe("isTravelPostingMatched", () => {
  it("compares whole rupees as the database trigger does", () => {
    expect(roundWholeRupees(summarizeTravelRows([
      { premium: "13225", commissionPercentage: "40" },
      { premium: "13225", commissionPercentage: "40" },
    ]).payableOwn).toString()).toBe("15870");
    expect(
      isTravelPostingMatched(
        summarizeTravelRows([{ premium: "42550", commissionPercentage: "43.45" }]).payableOwn,
        new Decimal("24062"),
      ),
    ).toBe(true);
  });

  it("rejects a transfer total that differs by a rupee", () => {
    expect(isTravelPostingMatched(new Decimal("47610"), new Decimal("47611"))).toBe(false);
  });
});
