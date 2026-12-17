/**
 * CENTRALIZED FINANCIAL CALCULATION ENGINE — SINGLE SOURCE OF TRUTH
 *
 * Every module (deals, dashboard, pipeline, accounts, reports, analytics,
 * operations, exports, bulk & travel policies) MUST use calculateDealFinancials().
 * Never recreate these formulas anywhere else.
 *
 * Mirrors the database generated columns on public.deals exactly:
 * every displayed component is rounded to 2dp first and downstream values
 * (Total Income, Income %, Tagged Premium %, Tagged Premium) are derived from
 * those rounded components. Percentages are stored/returned at 6dp.
 */

import Decimal from "decimal.js";

/** Tax deducted from commission (17%). Fixed per client specification. */
export const COMMISSION_TAX_RATE = 0.17;
/** Tax deducted from marketing budget (9%). Fixed per client specification. */
export const MARKETING_TAX_RATE = 0.09;
/** Fallback base percentage when the configurable app setting is unavailable. */
export const DEFAULT_BASE_PERCENTAGE = 13;

export interface DealFinancialInputs {
  gross_premium?: number | string | null;
  /** Manually entered, independent value. Never derived from gross premium. */
  net_premium?: number | string | null;
  commission_percentage?: number | string | null;
  marketing_budget_percentage?: number | string | null;
  loading?: number | string | null;
  b2b_commission?: number | string | null;
  /** Configurable base percentage (default 13). */
  base_percentage?: number | string | null;
}

export interface DealFinancials {
  gross_premium: number;
  commission_percentage: number;
  marketing_budget_percentage: number;
  loading: number;
  b2b_commission: number;
  base_percentage: number;
  commission_before_tax: number;
  commission_tax: number;
  commission_after_tax: number;
  marketing_before_tax: number;
  marketing_tax: number;
  marketing_after_tax: number;
  /** Manually entered net premium (independent input, never negative). */
  net_premium: number;
  total_income: number;
  income_percentage: number;
  tagged_premium_percentage: number;
  tagged_premium: number;
}

/** Safe numeric coercion: null/undefined/NaN/Infinity → 0. */
export function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Exact decimal coercion that keeps string precision and maps invalid input to 0. */
function dec(v: unknown): Decimal {
  if (v instanceof Decimal) return v;
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (trimmed !== "") {
      try {
        const d = new Decimal(trimmed);
        if (d.isFinite()) return d;
      } catch {
        // fall through to zero
      }
    }
    return new Decimal(0);
  }
  if (typeof v === "number") {
    return Number.isFinite(v) ? new Decimal(v) : new Decimal(0);
  }
  if (v === null || v === undefined) return new Decimal(0);
  try {
    const d = new Decimal(String(v));
    return d.isFinite() ? d : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

function roundDp(d: Decimal, dp: number): Decimal {
  return d.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
}

/** Round to `d` decimals using Postgres-compatible half-up rounding. */
export function round(n: number, d = 2): number {
  if (!Number.isFinite(n)) return 0;
  return roundDp(dec(n), d).toNumber();
}

/**
 * The authoritative calculation. Each component is rounded to 2dp (matching
 * Postgres numeric columns), and downstream values use the rounded amounts so
 * the displayed ledger always adds up. Non-negative inputs are clamped to zero
 * to mirror the database triggers.
 */
export function calculateDealFinancials(input: DealFinancialInputs): DealFinancials {
  const zero = new Decimal(0);
  const gross = Decimal.max(zero, dec(input.gross_premium));
  const net = Decimal.max(zero, dec(input.net_premium));
  const commPct = Decimal.max(zero, dec(input.commission_percentage));
  const mktPct = Decimal.max(zero, dec(input.marketing_budget_percentage));
  const loading = roundDp(Decimal.max(zero, dec(input.loading)), 2);
  const b2b = roundDp(Decimal.max(zero, dec(input.b2b_commission)), 2);
  const baseRaw = dec(input.base_percentage);
  const base = baseRaw.gt(0) ? baseRaw : new Decimal(DEFAULT_BASE_PERCENTAGE);

  const commBefore = roundDp(gross.times(commPct).div(100), 2);
  const commTax = roundDp(commBefore.times(COMMISSION_TAX_RATE), 2);
  const commAfter = commBefore.minus(commTax);

  const mktBefore = roundDp(gross.times(mktPct).div(100), 2);
  const mktTax = roundDp(mktBefore.times(MARKETING_TAX_RATE), 2);
  const mktAfter = mktBefore.minus(mktTax);

  // Client Premium & Commission formula:
  // Total Income = Commission After Tax + Marketing Budget After Tax + Loading + B2B Commission
  const totalIncome = roundDp(commAfter.plus(mktAfter).plus(loading).plus(b2b), 2);

  const incomePct = gross.gt(0)
    ? roundDp(totalIncome.div(gross).times(100), 6)
    : zero;
  const taggedPct =
    gross.gt(0) && base.gt(0) ? roundDp(incomePct.div(base).times(100), 6) : zero;
  const tagged =
    gross.gt(0) && base.gt(0)
      ? taggedPct.lt(100)
        ? roundDp(taggedPct.div(100).times(gross), 2)
        : roundDp(gross, 2)
      : zero;

  return {
    gross_premium: roundDp(gross, 2).toNumber(),
    commission_percentage: commPct.toNumber(),
    marketing_budget_percentage: mktPct.toNumber(),
    loading: loading.toNumber(),
    b2b_commission: b2b.toNumber(),
    base_percentage: base.toNumber(),
    commission_before_tax: commBefore.toNumber(),
    commission_tax: commTax.toNumber(),
    commission_after_tax: commAfter.toNumber(),
    marketing_before_tax: mktBefore.toNumber(),
    marketing_tax: mktTax.toNumber(),
    marketing_after_tax: mktAfter.toNumber(),
    net_premium: roundDp(net, 2).toNumber(),
    total_income: totalIncome.toNumber(),
    income_percentage: incomePct.toNumber(),
    tagged_premium_percentage: taggedPct.toNumber(),
    tagged_premium: tagged.toNumber(),
  };
}

/**
 * Aggregate many deals through the same engine (bulk policies, travel rows,
 * dashboards, reports and exports). Percentages are derived from the totals.
 */
export function aggregateDealFinancials(
  deals: DealFinancialInputs[],
  basePercentage: number = DEFAULT_BASE_PERCENTAGE,
) {
  const baseDec = dec(basePercentage);
  const base = baseDec.gt(0) ? baseDec : new Decimal(DEFAULT_BASE_PERCENTAGE);
  type AccKey =
    | "gross_premium"
    | "net_premium"
    | "commission_before_tax"
    | "commission_tax"
    | "commission_after_tax"
    | "marketing_before_tax"
    | "marketing_tax"
    | "marketing_after_tax"
    | "total_income"
    | "tagged_premium";
  const keys: AccKey[] = [
    "gross_premium",
    "net_premium",
    "commission_before_tax",
    "commission_tax",
    "commission_after_tax",
    "marketing_before_tax",
    "marketing_tax",
    "marketing_after_tax",
    "total_income",
    "tagged_premium",
  ];
  const acc = Object.fromEntries(keys.map((k) => [k, new Decimal(0)])) as Record<
    AccKey,
    Decimal
  >;

  for (const d of deals) {
    const f = calculateDealFinancials({ ...d, base_percentage: d.base_percentage ?? base.toNumber() });
    for (const key of keys) {
      acc[key] = acc[key].plus(new Decimal(f[key]));
    }
  }

  const incomePct = acc.gross_premium.gt(0)
    ? roundDp(acc.total_income.div(acc.gross_premium).times(100), 6)
    : new Decimal(0);
  const taggedPct =
    acc.gross_premium.gt(0) && base.gt(0)
      ? roundDp(incomePct.div(base).times(100), 6)
      : new Decimal(0);

  return {
    gross_premium: roundDp(acc.gross_premium, 2).toNumber(),
    net_premium: roundDp(acc.net_premium, 2).toNumber(),
    commission_before_tax: roundDp(acc.commission_before_tax, 2).toNumber(),
    commission_tax: roundDp(acc.commission_tax, 2).toNumber(),
    commission_after_tax: roundDp(acc.commission_after_tax, 2).toNumber(),
    marketing_before_tax: roundDp(acc.marketing_before_tax, 2).toNumber(),
    marketing_tax: roundDp(acc.marketing_tax, 2).toNumber(),
    marketing_after_tax: roundDp(acc.marketing_after_tax, 2).toNumber(),
    total_income: roundDp(acc.total_income, 2).toNumber(),
    tagged_premium: roundDp(acc.tagged_premium, 2).toNumber(),
    base_percentage: base.toNumber(),
    income_percentage: incomePct.toNumber(),
    tagged_premium_percentage: taggedPct.toNumber(),
  };
}
