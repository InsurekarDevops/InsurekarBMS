import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { calculateDealFinancials } from "@/lib/calc";
import {
  computeUnifiedFinancialMetrics,
  type FinancialDealInput,
  type FinancialInstallmentInput,
} from "./financial-metrics.service";

const financials = (deal: FinancialDealInput) =>
  calculateDealFinancials({
    gross_premium: deal.grossPremium,
    net_premium: deal.netPremium,
    commission_percentage: deal.commissionPercentage ?? 0,
    marketing_budget_percentage: deal.marketingBudgetPercentage ?? 0,
    loading: deal.loading ?? 0,
    b2b_commission: deal.b2bCommission ?? 0,
    base_percentage: deal.basePercentage ?? 13,
  });

describe("computeUnifiedFinancialMetrics", () => {
  it("reports the deal's own gross/net and calculates income from the engine", () => {
    const deals: FinancialDealInput[] = [
      {
        id: "d1",
        grossPremium: "115000.00",
        netPremium: "100000.00",
        basePercentage: "13",
        commissionPercentage: "10",
        marketingBudgetPercentage: "2",
        loading: "500",
        b2bCommission: "250",
        isWon: true,
        isLost: false,
      },
      {
        id: "d2",
        grossPremium: "57500.50",
        netPremium: "50000.25",
        basePercentage: "15",
        commissionPercentage: "12",
        isWon: true,
        isLost: false,
      },
      {
        id: "d3",
        grossPremium: "99999.00",
        netPremium: "80000.00",
        basePercentage: "13",
        commissionPercentage: "10",
        isWon: false,
        isLost: true,
      },
    ];

    const summary = computeUnifiedFinancialMetrics(deals, new Map());

    const expectedIncome = new Decimal(financials(deals[0]).total_income)
      .plus(financials(deals[1]).total_income)
      .toFixed(2);
    const expectedTagged = new Decimal(financials(deals[0]).tagged_premium)
      .plus(financials(deals[1]).tagged_premium)
      .toFixed(2);

    expect(summary.wonCount).toBe(2);
    expect(summary.lostCount).toBe(1);
    expect(summary.wonGrossPremium).toBe("172500.50");
    expect(summary.wonNetPremium).toBe("150000.25");
    // Income includes commission after tax + marketing after tax + loading + b2b,
    // not `net × commission%`.
    expect(summary.wonIncome).toBe(expectedIncome);
    expect(summary.totalIncome).toBe(expectedIncome);
    // Tagged comes from gross premium, never from `net × base%`.
    expect(summary.wonTaggedPremium).toBe(expectedTagged);
  });

  it("prefers the stored generated columns when the row carries them", () => {
    const deal: FinancialDealInput = {
      id: "stored",
      grossPremium: "450000.00",
      netPremium: "400000.00",
      basePercentage: "13",
      commissionPercentage: "10",
      totalIncome: "56025.00",
      taggedPremium: "430961.54",
      isWon: true,
      isLost: false,
    };

    const summary = computeUnifiedFinancialMetrics([deal], new Map());
    expect(summary.wonIncome).toBe("56025.00");
    expect(summary.wonTaggedPremium).toBe("430961.54");
  });

  it("keeps sold premium on a Won instalment deal but recognises income/tagged only when collected", () => {
    const deals: FinancialDealInput[] = [
      {
        id: "inst-deal",
        grossPremium: "100000.00",
        netPremium: "80000.00",
        basePercentage: "13",
        commissionPercentage: "10",
        isWon: true,
        isLost: false,
      },
    ];
    const full = financials(deals[0]);

    const installments = new Map<string, FinancialInstallmentInput[]>([
      [
        "inst-deal",
        [
          {
            dealId: "inst-deal",
            amount: "50000.00",
            grossPremium: "50000.00",
            netPremium: "40000.00",
            paidAmount: "50000.00",
            paymentStatus: "paid",
          },
          {
            dealId: "inst-deal",
            amount: "50000.00",
            grossPremium: "50000.00",
            netPremium: "40000.00",
            paidAmount: "0.00",
            paymentStatus: "pending",
          },
        ],
      ],
    ]);

    const summary = computeUnifiedFinancialMetrics(deals, installments);
    // A half-collected Won deal still sold 100,000 — gross/net stay full, but
    // "tag only when paid" recognises half the income and tagged premium.
    expect(summary.wonGrossPremium).toBe("100000.00");
    expect(summary.wonNetPremium).toBe("80000.00");
    expect(summary.wonIncome).toBe(new Decimal(full.total_income).div(2).toFixed(2));
    expect(summary.wonTaggedPremium).toBe(new Decimal(full.tagged_premium).div(2).toFixed(2));

    const fullyPaid = computeUnifiedFinancialMetrics(
      deals,
      new Map([
        [
          "inst-deal",
          [
            {
              dealId: "inst-deal",
              amount: "50000.00",
              grossPremium: "50000.00",
              netPremium: "40000.00",
              paidAmount: "50000.00",
              paymentStatus: "paid",
            },
            {
              dealId: "inst-deal",
              amount: "50000.00",
              grossPremium: "50000.00",
              netPremium: "40000.00",
              paidAmount: "50000.00",
              paymentStatus: "paid",
            },
          ],
        ],
      ]),
    );
    expect(fullyPaid.wonIncome).toBe(new Decimal(full.total_income).toFixed(2));
    expect(fullyPaid.wonTaggedPremium).toBe(new Decimal(full.tagged_premium).toFixed(2));
  });

  it("uses `amount` (shared due helper) and caps partial/overpaid rows per instalment", () => {
    const deal: FinancialDealInput = {
      id: "quarterly",
      grossPremium: "100000.00",
      netPremium: "80000.00",
      basePercentage: "13",
      commissionPercentage: "10",
      isWon: true,
      isLost: false,
    };
    const full = financials(deal);
    const summary = computeUnifiedFinancialMetrics(
      [deal],
      new Map([
        [
          "quarterly",
          [
            {
              dealId: "quarterly",
              amount: "25000.00",
              grossPremium: "40000.00",
              netPremium: "0",
              paidAmount: "30000.00",
              paymentStatus: "partial",
            },
            {
              dealId: "quarterly",
              amount: "25000.00",
              grossPremium: "0",
              netPremium: "0",
              paidAmount: "0.00",
              paymentStatus: "due",
            },
          ],
        ],
      ]),
    );
    // Due = 25,000 + 25,000; collected is capped at 25,000 for the first row.
    expect(summary.wonIncome).toBe(new Decimal(full.total_income).div(2).toFixed(2));
    expect(summary.wonTaggedPremium).toBe(new Decimal(full.tagged_premium).div(2).toFixed(2));
  });

  it("hews to the paid share even when legacy instalment rows double the deal gross", () => {
    const deal: FinancialDealInput = {
      id: "legacy-doubled",
      grossPremium: "773235.00",
      netPremium: "700000.00",
      basePercentage: "13",
      commissionPercentage: "10",
      isWon: true,
      isLost: false,
    };
    const full = financials(deal);
    const summary = computeUnifiedFinancialMetrics(
      [deal],
      new Map([
        [
          "legacy-doubled",
          [
            {
              dealId: "legacy-doubled",
              amount: "773235.00",
              grossPremium: "773235.00",
              netPremium: "700000.00",
              paidAmount: "773235.00",
              paymentStatus: "paid",
            },
            {
              dealId: "legacy-doubled",
              amount: "773235.00",
              grossPremium: "773235.00",
              netPremium: "0.00",
              paidAmount: "0.00",
              paymentStatus: "due",
            },
          ],
        ],
      ]),
    );
    // One of two equal rows is paid: 50% collected, never 200% because the
    // legacy plan's total is double the deal's own Gross Premium.
    expect(summary.wonGrossPremium).toBe("773235.00");
    expect(summary.wonIncome).toBe(new Decimal(full.total_income).div(2).toFixed(2));
    expect(summary.wonTaggedPremium).toBe(new Decimal(full.tagged_premium).div(2).toFixed(2));
  });

  it("recognises income and tagging on open deals only up to what was collected", () => {
    const deal: FinancialDealInput = {
      id: "open",
      grossPremium: "100000.00",
      netPremium: "80000.00",
      basePercentage: "13",
      commissionPercentage: "10",
      isWon: false,
      isLost: false,
    };
    const full = financials(deal);

    const half = computeUnifiedFinancialMetrics(
      [deal],
      new Map([
        [
          "open",
          [
            {
              dealId: "open",
              grossPremium: "50000.00",
              netPremium: "40000.00",
              paidAmount: "50000.00",
              paymentStatus: "paid",
            },
            {
              dealId: "open",
              grossPremium: "50000.00",
              netPremium: "40000.00",
              paidAmount: "0.00",
              paymentStatus: "pending",
            },
          ],
        ],
      ]),
    );

    expect(half.activeGrossPremium).toBe("100000.00");
    expect(half.activeIncome).toBe(new Decimal(full.total_income).div(2).toFixed(2));
    expect(half.activeTaggedPremium).toBe(new Decimal(full.tagged_premium).div(2).toFixed(2));
    expect(half.wonCount).toBe(0);

    const nothingPaid = computeUnifiedFinancialMetrics(
      [deal],
      new Map([
        [
          "open",
          [
            {
              dealId: "open",
              grossPremium: "100000.00",
              netPremium: "80000.00",
              paidAmount: "0.00",
              paymentStatus: "pending",
            },
          ],
        ],
      ]),
    );
    expect(nothingPaid.activeIncome).toBe("0.00");
    expect(nothingPaid.activeTaggedPremium).toBe("0.00");
  });
});
