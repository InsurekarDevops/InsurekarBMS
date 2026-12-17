import Decimal from "decimal.js";
import {
  planCollectedRatio,
  planCollectedTotal,
  type InstallmentPaymentInput,
} from "@/lib/installments";

export interface DealIncomeFigures {
  gross: Decimal;
  net: Decimal;
  basePct: Decimal;
  commPct: Decimal;
  mktPct: Decimal;
  loading: Decimal;
  b2bComm: Decimal;
  taggedAuto: Decimal;
  commBefore: Decimal;
  commTax: Decimal;
  commAfter: Decimal;
  mktBefore: Decimal;
  mktTax: Decimal;
  mktAfter: Decimal;
  totalIncome: Decimal;
  incomePct: Decimal;
  taggedPct: Decimal;
}

export interface RecognizedDealIncome extends DealIncomeFigures {
  paidRatio: Decimal;
}

function toDec(value: string | number | null | undefined): Decimal {
  try {
    return new Decimal(value ?? 0);
  } catch {
    return new Decimal(0);
  }
}

/**
 * "Tag only when paid": a deal with instalments recognises commission,
 * marketing, total income and tagged premium only up to the collected share
 * of the plan. A single-payment deal (no rows) keeps the full deal figures.
 */
export function recognizeDealIncomeForPlan(
  stats: DealIncomeFigures,
  rows: readonly InstallmentPaymentInput[],
): RecognizedDealIncome {
  const paidRatio = planCollectedRatio(rows);
  if (paidRatio.eq(1)) {
    return { ...stats, paidRatio };
  }
  return {
    ...stats,
    paidRatio,
    commBefore: stats.commBefore.mul(paidRatio),
    commTax: stats.commTax.mul(paidRatio),
    commAfter: stats.commAfter.mul(paidRatio),
    mktBefore: stats.mktBefore.mul(paidRatio),
    mktTax: stats.mktTax.mul(paidRatio),
    mktAfter: stats.mktAfter.mul(paidRatio),
    loading: stats.loading.mul(paidRatio),
    b2bComm: stats.b2bComm.mul(paidRatio),
    totalIncome: stats.totalIncome.mul(paidRatio),
    incomePct: stats.incomePct.mul(paidRatio),
    taggedAuto: stats.taggedAuto.mul(paidRatio),
    taggedPct: stats.taggedPct.mul(paidRatio),
  };
}

export interface DealPlanSummary {
  collected: Decimal;
  outstanding: Decimal;
  grossAll: Decimal;
  netAll: Decimal;
  b2b: Decimal;
  tagged: Decimal;
  commBefore: Decimal;
  commTax: Decimal;
  commAfter: Decimal;
  mktBefore: Decimal;
  mktTax: Decimal;
  mktAfter: Decimal;
  loading: Decimal;
  totalIncome: Decimal;
}

/**
 * Summary boxes for the instalment-plan card. Income/tagged figures use the
 * same collected-basis recognition as the deal card, scaled only up to the
 * premium the plan covers (coverage is capped at 100% so legacy doubled
 * instalment rows cannot inflate the figures above the deal's own totals).
 */
export function buildDealPlanSummary(
  recognized: DealIncomeFigures,
  rows: readonly (InstallmentPaymentInput & { amount?: string | number | null })[],
): DealPlanSummary {
  if (rows.length === 0) {
    return {
      collected: new Decimal(0),
      outstanding: recognized.gross,
      grossAll: recognized.gross,
      netAll: recognized.net,
      b2b: recognized.b2bComm,
      tagged: recognized.taggedAuto,
      commBefore: recognized.commBefore,
      commTax: recognized.commTax,
      commAfter: recognized.commAfter,
      mktBefore: recognized.mktBefore,
      mktTax: recognized.mktTax,
      mktAfter: recognized.mktAfter,
      loading: recognized.loading,
      totalIncome: recognized.totalIncome,
    };
  }

  let grossAll = new Decimal(0);
  for (const row of rows) {
    grossAll = grossAll.add(toDec(row.amount));
  }
  // Shared definition: a row marked paid without an amount counts fully,
  // a partial payment counts whatever was actually received.
  const collected = planCollectedTotal(rows);
  const outstanding = Decimal.max(0, grossAll.sub(collected));

  const planCoverage = recognized.gross.gt(0)
    ? Decimal.min(1, grossAll.div(recognized.gross))
    : new Decimal(0);
  const commBefore = recognized.commBefore.mul(planCoverage);
  const commTax = recognized.commTax.mul(planCoverage);
  const commAfter = recognized.commAfter.mul(planCoverage);
  const mktBefore = recognized.mktBefore.mul(planCoverage);
  const mktTax = recognized.mktTax.mul(planCoverage);
  const mktAfter = recognized.mktAfter.mul(planCoverage);
  const loading = recognized.loading.mul(planCoverage);
  const b2b = recognized.b2bComm.mul(planCoverage);
  const totalIncome = commAfter.add(mktAfter).add(loading).add(b2b);
  const tagged = recognized.taggedAuto.mul(planCoverage);

  return {
    collected,
    outstanding,
    grossAll,
    netAll: recognized.net.mul(planCoverage),
    b2b,
    tagged,
    commBefore,
    commTax,
    commAfter,
    mktBefore,
    mktTax,
    mktAfter,
    loading,
    totalIncome,
  };
}
