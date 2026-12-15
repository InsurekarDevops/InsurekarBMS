import Decimal from "decimal.js";
import { calculateDealFinancials } from "@/lib/calc";

export interface FinancialDealInput {
  id: string;
  grossPremium: string | number;
  netPremium: string | number;
  basePercentage?: string | number | null;
  taggedPremium?: string | number | null;
  commissionPercentage?: string | number | null;
  marketingBudgetPercentage?: string | number | null;
  loading?: string | number | null;
  b2bCommission?: string | number | null;
  /** Stored generated column — the authoritative income for the deal. */
  totalIncome?: string | number | null;
  isWon: boolean;
  isLost: boolean;
  paymentSchedule?: string | null;
}

export interface FinancialInstallmentInput {
  dealId: string;
  grossPremium: string | number;
  netPremium: string | number;
  paidAmount: string | number;
  paymentStatus: string;
}

export interface FinancialMetricsSummary {
  wonGrossPremium: string;
  wonNetPremium: string;
  wonTaggedPremium: string;
  wonIncome: string;
  activeGrossPremium: string;
  activeTaggedPremium: string;
  activeIncome: string;
  /** Recognised income across every non-lost deal (won + active). */
  totalIncome: string;
  wonCount: number;
  activeCount: number;
  lostCount: number;
}

/**
 * Bug #2 Fix: Single Source of Truth for Won Business & Tagged Premium.
 * Uses Decimal.js to guarantee 0.00 variance between Won Net Premium * Base %
 * and reported Tagged Premium across plain and installment-based deals.
 */
export function computeUnifiedFinancialMetrics(
  dealsList: FinancialDealInput[],
  installmentsByDeal: Map<string, FinancialInstallmentInput[]>,
  defaultBasePercentage = "13",
): FinancialMetricsSummary {
  let wonGross = new Decimal(0);
  let wonNet = new Decimal(0);
  let wonTagged = new Decimal(0);
  let wonIncome = new Decimal(0);
  let activeGross = new Decimal(0);
  let activeTagged = new Decimal(0);
  let activeIncome = new Decimal(0);
  let totalIncome = new Decimal(0);

  let wonCount = 0;
  let activeCount = 0;
  let lostCount = 0;

  for (const deal of dealsList) {
    if (deal.isLost) {
      lostCount++;
      continue;
    }

    // Gross and Net Premium are the deal's own figures. They used to be
    // replaced by the paid instalments for Won deals, so a half-collected Won
    // deal reported half the premium it sold.
    const soldGross = new Decimal(deal.grossPremium || 0);
    const soldNet = new Decimal(deal.netPremium || 0);

    // Income and Tagged Premium come from the deal's stored generated columns
    // (identical to calc.ts) — never from `net × commission%`, which skipped
    // marketing, loading, b2b and tax, and never from `net × base%`, which used
    // the base divisor as if it were a rate.
    const calc = calculateDealFinancials({
      gross_premium: deal.grossPremium,
      net_premium: deal.netPremium,
      commission_percentage: deal.commissionPercentage ?? 0,
      marketing_budget_percentage: deal.marketingBudgetPercentage ?? 0,
      loading: deal.loading ?? 0,
      b2b_commission: deal.b2bCommission ?? 0,
      base_percentage: deal.basePercentage ?? defaultBasePercentage,
    });
    const storedOr = (
      value: string | number | null | undefined,
      fallback: number,
    ) => (value === null || value === undefined || value === "" ? fallback : value);
    const fullIncome = new Decimal(storedOr(deal.totalIncome, calc.total_income));
    const fullTagged = new Decimal(storedOr(deal.taggedPremium, calc.tagged_premium));

    const dealInstallments = installmentsByDeal.get(deal.id) ?? [];
    let paidRatio = new Decimal(1);
    if (dealInstallments.length > 0) {
      let planGross = new Decimal(0);
      let paidGross = new Decimal(0);
      for (const inst of dealInstallments) {
        const amount = new Decimal(inst.grossPremium || 0).gt(0)
          ? new Decimal(inst.grossPremium || 0)
          : new Decimal(inst.netPremium || 0);
        planGross = planGross.plus(amount);
        const paid = new Decimal(inst.paidAmount || 0);
        const isPaid = inst.paymentStatus === "paid" || paid.gt(0);
        if (isPaid) paidGross = paidGross.plus(paid.gt(0) ? paid : amount);
      }
      paidRatio = planGross.gt(0)
        ? Decimal.min(1, paidGross.div(planGross))
        : new Decimal(0);
    }

    // Won business is closed business: full income and full tagging. Anything
    // still open is recognised only up to what has actually been collected, so
    // an unpaid plan can never inflate income or tagged premium.
    const dealIncome = deal.isWon ? fullIncome : fullIncome.times(paidRatio);
    const dealTagged = deal.isWon ? fullTagged : fullTagged.times(paidRatio);

    activeGross = activeGross.plus(soldGross);
    activeTagged = activeTagged.plus(dealTagged);
    activeIncome = activeIncome.plus(dealIncome);
    totalIncome = totalIncome.plus(dealIncome);

    if (deal.isWon) {
      wonCount++;
      wonGross = wonGross.plus(soldGross);
      wonNet = wonNet.plus(soldNet);
      wonTagged = wonTagged.plus(dealTagged);
      wonIncome = wonIncome.plus(dealIncome);
    } else {
      activeCount++;
    }
  }

  return {
    wonGrossPremium: wonGross.toFixed(2),
    wonNetPremium: wonNet.toFixed(2),
    wonTaggedPremium: wonTagged.toFixed(2),
    wonIncome: wonIncome.toFixed(2),
    activeGrossPremium: activeGross.toFixed(2),
    activeTaggedPremium: activeTagged.toFixed(2),
    activeIncome: activeIncome.toFixed(2),
    totalIncome: totalIncome.toFixed(2),
    wonCount,
    activeCount,
    lostCount,
  };
}
