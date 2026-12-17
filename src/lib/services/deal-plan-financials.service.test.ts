import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  buildDealPlanSummary,
  recognizeDealIncomeForPlan,
  type DealIncomeFigures,
} from "./deal-plan-financials.service";

function incomeFigures(overrides: Partial<DealIncomeFigures> = {}): DealIncomeFigures {
  return {
    gross: new Decimal("100000.00"),
    net: new Decimal("80000.00"),
    basePct: new Decimal("13"),
    commPct: new Decimal("10"),
    mktPct: new Decimal("2"),
    loading: new Decimal("500.00"),
    b2bComm: new Decimal("250.00"),
    taggedAuto: new Decimal("130000.00"),
    commBefore: new Decimal("10000.00"),
    commTax: new Decimal("1700.00"),
    commAfter: new Decimal("8300.00"),
    mktBefore: new Decimal("2000.00"),
    mktTax: new Decimal("180.00"),
    mktAfter: new Decimal("1820.00"),
    totalIncome: new Decimal("10870.00"),
    incomePct: new Decimal("10.87"),
    taggedPct: new Decimal("130.00"),
    ...overrides,
  };
}

const halfPaidQuarterly = [
  { amount: "25000.00", grossPremium: "25000.00", paidAmount: "25000.00", paymentStatus: "paid" },
  { amount: "25000.00", grossPremium: "25000.00", paidAmount: "0.00", paymentStatus: "due" },
  { amount: "25000.00", grossPremium: "25000.00", paidAmount: "0.00", paymentStatus: "due" },
  { amount: "25000.00", grossPremium: "25000.00", paidAmount: "0.00", paymentStatus: "due" },
];

describe("recognizeDealIncomeForPlan", () => {
  it("keeps a single-payment deal (no rows) at full income and tagged premium", () => {
    const recognized = recognizeDealIncomeForPlan(incomeFigures(), []);
    expect(recognized.paidRatio.toFixed(4)).toBe("1.0000");
    expect(recognized.totalIncome.toFixed(2)).toBe("10870.00");
    expect(recognized.taggedAuto.toFixed(2)).toBe("130000.00");
  });

  it("recognises only the collected share of a partially paid plan", () => {
    const recognized = recognizeDealIncomeForPlan(incomeFigures(), halfPaidQuarterly);
    expect(recognized.paidRatio.toFixed(4)).toBe("0.2500");
    expect(recognized.totalIncome.toFixed(2)).toBe("2717.50");
    expect(recognized.taggedAuto.toFixed(2)).toBe("32500.00");
    expect(recognized.commAfter.toFixed(2)).toBe("2075.00");
  });

  it("never exceeds 100% when overpaid", () => {
    const recognized = recognizeDealIncomeForPlan(incomeFigures(), [
      { amount: "50000.00", paidAmount: "80000.00", paymentStatus: "paid" },
      { amount: "50000.00", paidAmount: "60000.00", paymentStatus: "paid" },
    ]);
    expect(recognized.paidRatio.toFixed(4)).toBe("1.0000");
    expect(recognized.totalIncome.toFixed(2)).toBe("10870.00");
  });
});

describe("buildDealPlanSummary", () => {
  it("uses the collected-basis figures for a normal quarterly plan", () => {
    const recognized = recognizeDealIncomeForPlan(incomeFigures(), halfPaidQuarterly);
    const plan = buildDealPlanSummary(recognized, halfPaidQuarterly);
    expect(plan.collected.toFixed(2)).toBe("25000.00");
    expect(plan.outstanding.toFixed(2)).toBe("75000.00");
    expect(plan.grossAll.toFixed(2)).toBe("100000.00");
    expect(plan.tagged.toFixed(2)).toBe("32500.00");
    expect(plan.totalIncome.toFixed(2)).toBe("2717.50");
  });

  it("does not double count legacy doubled rows beyond the deal's own figures", () => {
    const doubled = [
      { amount: "773235.00", paidAmount: "773235.00", paymentStatus: "paid" },
      { amount: "773235.00", paidAmount: "0.00", paymentStatus: "due" },
    ];
    const stats = incomeFigures({
      gross: new Decimal("773235.00"),
      net: new Decimal("700000.00"),
      taggedAuto: new Decimal("1005205.50"),
      commBefore: new Decimal("40000.00"),
      commTax: new Decimal("6800.00"),
      commAfter: new Decimal("33200.00"),
      mktBefore: new Decimal("8000.00"),
      mktTax: new Decimal("720.00"),
      mktAfter: new Decimal("7280.00"),
      loading: new Decimal("2000.00"),
      b2bComm: new Decimal("1000.00"),
      totalIncome: new Decimal("43480.00"),
    });
    const recognized = recognizeDealIncomeForPlan(stats, doubled);
    const plan = buildDealPlanSummary(recognized, doubled);
    expect(recognized.paidRatio.toFixed(4)).toBe("0.5000");
    expect(plan.tagged.toFixed(2)).toBe("502602.75");
    expect(plan.totalIncome.toFixed(2)).toBe("21740.00");
    expect(plan.netAll.toFixed(2)).toBe("700000.00");
  });
});
