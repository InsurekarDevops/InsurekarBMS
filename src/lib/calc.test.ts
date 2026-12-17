import { describe, it, expect } from "vitest";
import {
  aggregateDealFinancials,
  calculateDealFinancials,
  round,
  DEFAULT_BASE_PERCENTAGE,
} from "./calc";

describe("calculateDealFinancials", () => {
  it("Test Case 1 — standard deal", () => {
    const f = calculateDealFinancials({
      gross_premium: 1_000_000,
      commission_percentage: 10,
      marketing_budget_percentage: 5,
      loading: 10_000,
      b2b_commission: 5_000,
      net_premium: 1_150_000,
      base_percentage: 13,
    });
    expect(f.commission_before_tax).toBe(100_000);
    expect(f.commission_tax).toBe(17_000);
    expect(f.commission_after_tax).toBe(83_000);
    expect(f.marketing_before_tax).toBe(50_000);
    expect(f.marketing_tax).toBe(4_500);
    expect(f.marketing_after_tax).toBe(45_500);
    expect(f.total_income).toBe(143_500); // loading added, B2B commission added
    expect(f.income_percentage).toBe(14.35);
    expect(f.tagged_premium_percentage).toBeCloseTo(110.384615, 5);
    expect(f.tagged_premium).toBe(1_000_000); // >= 100% → gross premium
    expect(f.net_premium).toBe(1_150_000); // manual, independent input
  });

  it("Test Case 2 — tagged premium below 100%", () => {
    const f = calculateDealFinancials({
      gross_premium: 1_000_000,
      // 17 significant digits are intentional: this is the percentage the
      // legacy sheet stored for the case under test.
      // eslint-disable-next-line no-loss-of-precision
      commission_percentage: 12.048192771084337, // → 100,000 total income
      marketing_budget_percentage: 0,
      loading: 0,
      b2b_commission: 0,
      base_percentage: 13,
    });
    expect(f.total_income).toBe(100_000);
    expect(f.income_percentage).toBeCloseTo(10, 6);
    expect(f.tagged_premium_percentage).toBeCloseTo(76.923077, 5);
    expect(f.tagged_premium).toBeCloseTo(769_230.77, 2);
  });

  it("net premium is manual and never derived from gross premium", () => {
    const f = calculateDealFinancials({
      gross_premium: 1_000_000,
      commission_percentage: 10,
      net_premium: 1_150_000,
    });
    expect(f.net_premium).toBe(1_150_000);
    const none = calculateDealFinancials({ gross_premium: 1_000_000, commission_percentage: 10 });
    expect(none.net_premium).toBe(0);
    const negative = calculateDealFinancials({ gross_premium: 1_000_000, net_premium: -5 });
    expect(negative.net_premium).toBe(0);
  });

  it("Test Case 3 — zero premium, no division by zero", () => {
    const f = calculateDealFinancials({ gross_premium: 0, commission_percentage: 10 });
    expect(f.income_percentage).toBe(0);
    expect(f.tagged_premium_percentage).toBe(0);
    expect(f.tagged_premium).toBe(0);
    expect(f.total_income).toBe(0);
  });

  it("handles null / missing / invalid values", () => {
    const f = calculateDealFinancials({
      gross_premium: null,
      commission_percentage: null,
      marketing_budget_percentage: undefined,
      loading: null,
      b2b_commission: "abc" as unknown as number,
      base_percentage: 0,
    });
    expect(f.base_percentage).toBe(DEFAULT_BASE_PERCENTAGE);
    expect(f.total_income).toBe(0);
    expect(f.tagged_premium).toBe(0);
  });

  it("accepts numeric strings from the database", () => {
    const f = calculateDealFinancials({
      gross_premium: "1000000",
      commission_percentage: "10",
      marketing_budget_percentage: "5",
      loading: "10000",
      b2b_commission: "5000",
      base_percentage: "13",
    });
    expect(f.total_income).toBe(143_500);
  });

  it("tagged premium exactly at 100% returns gross premium", () => {
    const f = calculateDealFinancials({
      gross_premium: 1_000_000,
      commission_percentage: 0,
      marketing_budget_percentage: 0,
      loading: 130_000, // income% = 13 → tagged% = 100
      b2b_commission: 0,
      base_percentage: 13,
    });
    expect(f.tagged_premium_percentage).toBe(100);
    expect(f.tagged_premium).toBe(1_000_000);
  });

  it("adds loading and B2B commission to total income", () => {
    const base = {
      gross_premium: 500_000,
      commission_percentage: 10,
      marketing_budget_percentage: 5,
    };
    const without = calculateDealFinancials(base);
    const with_ = calculateDealFinancials({ ...base, loading: 1_000, b2b_commission: 2_000 });
    expect(with_.total_income).toBe(without.total_income + 3_000);
  });

  it("supports decimal percentages, small and very large premiums", () => {
    const small = calculateDealFinancials({ gross_premium: 100, commission_percentage: 12.375 });
    // Commission before tax rounds to 12.38; tax is 17% of the rounded amount
    // (2.10), leaving 10.28 (previously 10.27 from tax on the unrounded base).
    expect(small.commission_before_tax).toBe(12.38);
    expect(small.commission_tax).toBe(2.1);
    expect(small.commission_after_tax).toBe(10.28);

    const large = calculateDealFinancials({
      gross_premium: 5_000_000_000,
      commission_percentage: 7.5,
    });
    expect(large.commission_before_tax).toBe(375_000_000);
    expect(large.commission_after_tax).toBe(311_250_000);
  });

  it("uses the default base percentage when none is supplied", () => {
    const f = calculateDealFinancials({ gross_premium: 1_000_000, commission_percentage: 10 });
    expect(f.base_percentage).toBe(13);
  });

  it("Total Income equals the sum of the rounded displayed components", () => {
    // Previously DB/calc rounded once at the end and could differ by PKR 0.01
    // from the displayed component columns.
    const f = calculateDealFinancials({
      gross_premium: 10_806,
      commission_percentage: 15,
      marketing_budget_percentage: 10,
      loading: 0,
      b2b_commission: 1_620.9,
      base_percentage: 13,
    });
    expect(f.commission_before_tax).toBe(1_620.9);
    expect(f.commission_tax).toBe(275.55);
    expect(f.commission_after_tax).toBe(1_345.35);
    expect(f.marketing_before_tax).toBe(1_080.6);
    expect(f.marketing_tax).toBe(97.25);
    expect(f.marketing_after_tax).toBe(983.35);
    expect(f.total_income).toBe(3_949.6);
    expect(
      round(f.commission_after_tax + f.marketing_after_tax + f.loading + f.b2b_commission, 2),
    ).toBe(f.total_income);
  });

  it("Commission/Marketing After Tax equal Before Tax minus Tax exactly", () => {
    const samples = [
      { gross_premium: 79_357, commission_percentage: 38, marketing_budget_percentage: 10 },
      { gross_premium: 10_806, commission_percentage: 15, marketing_budget_percentage: 10 },
      { gross_premium: 9_381, commission_percentage: 15, marketing_budget_percentage: 10 },
      { gross_premium: 6_532, commission_percentage: 15, marketing_budget_percentage: 10 },
      { gross_premium: 316_726, commission_percentage: 25, marketing_budget_percentage: 10 },
    ];
    for (const sample of samples) {
      const f = calculateDealFinancials(sample);
      expect(round(f.commission_before_tax - f.commission_tax, 2)).toBe(f.commission_after_tax);
      expect(round(f.marketing_before_tax - f.marketing_tax, 2)).toBe(f.marketing_after_tax);
    }
  });

  it("returns Income % and Tagged Premium % at 6 decimals from rounded values", () => {
    const f = calculateDealFinancials({
      gross_premium: 3_000,
      commission_percentage: 10,
      base_percentage: 13,
    });
    // Commission before tax 300.00, tax 51.00, after 249.00
    // Income % = 249 / 3000 * 100 = 8.3; tagged % = 8.3 / 13 * 100 = 63.846154
    expect(f.income_percentage).toBe(8.3);
    expect(f.tagged_premium_percentage).toBe(63.846154);
    expect(f.tagged_premium).toBe(1_915.38);
  });

  it("clamps negative money and percentage inputs to zero", () => {
    const f = calculateDealFinancials({
      gross_premium: 1_000_000,
      net_premium: -100,
      commission_percentage: -10,
      marketing_budget_percentage: -5,
      loading: -1_000,
      b2b_commission: -2_000,
      base_percentage: -13,
    });
    expect(f.gross_premium).toBe(1_000_000);
    expect(f.net_premium).toBe(0);
    expect(f.commission_percentage).toBe(0);
    expect(f.marketing_budget_percentage).toBe(0);
    expect(f.loading).toBe(0);
    expect(f.b2b_commission).toBe(0);
    expect(f.commission_before_tax).toBe(0);
    expect(f.commission_after_tax).toBe(0);
    expect(f.marketing_after_tax).toBe(0);
    expect(f.total_income).toBe(0);
    expect(f.base_percentage).toBe(DEFAULT_BASE_PERCENTAGE);
  });
});

describe("aggregateDealFinancials (bulk & travel policies, dashboards, exports)", () => {
  it("sums bulk policy rows through the same engine", () => {
    const rows = [
      {
        gross_premium: 400_000,
        commission_percentage: 10,
        marketing_budget_percentage: 5,
        loading: 4_000,
        b2b_commission: 2_000,
        net_premium: 380_000,
      },
      {
        gross_premium: 600_000,
        commission_percentage: 10,
        marketing_budget_percentage: 5,
        loading: 6_000,
        b2b_commission: 3_000,
        net_premium: 570_000,
      },
    ];
    const agg = aggregateDealFinancials(rows, 13);
    const single = calculateDealFinancials({
      gross_premium: 1_000_000,
      commission_percentage: 10,
      marketing_budget_percentage: 5,
      loading: 10_000,
      b2b_commission: 5_000,
      net_premium: 950_000,
      base_percentage: 13,
    });
    expect(agg.gross_premium).toBe(single.gross_premium);
    expect(agg.net_premium).toBe(single.net_premium);
    expect(agg.total_income).toBe(single.total_income);
    expect(agg.income_percentage).toBeCloseTo(single.income_percentage, 6);
    expect(agg.tagged_premium_percentage).toBeCloseTo(single.tagged_premium_percentage, 6);
  });

  it("returns zeroes for an empty set", () => {
    const agg = aggregateDealFinancials([], 13);
    expect(agg.total_income).toBe(0);
    expect(agg.income_percentage).toBe(0);
    expect(agg.tagged_premium).toBe(0);
  });
});
