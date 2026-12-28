import Decimal from "decimal.js";

/**
 * Travel posting per-policy calculations (single source of truth for the deal
 * detail Travel Posting grid, exports and server-side header reconciliation).
 *
 * Payable to own company      = Premium − (Premium × Commission% / 100)
 * Payable to insurance company = Premium − (Premium × 45 / 100)
 * Loading                      = Payable to own company − Payable to insurance company
 *
 * Admin/Management may store manual `payable_own` / `payable_insurance`
 * overrides (database trigger enforces this); when present they win over the
 * calculated value and loading stays the difference between the two payables.
 */
export const TRAVEL_INSURANCE_PREMIUM_RATE = new Decimal("0.45");

export interface TravelRowFinancialInput {
  premium?: string | number | null;
  commissionPercentage?: string | number | null;
  payableOwn?: string | number | null;
  payableInsurance?: string | number | null;
}

export interface TravelRowFinancials {
  premium: Decimal;
  commissionAmount: Decimal;
  payableOwn: Decimal;
  loading: Decimal;
  payableInsurance: Decimal;
  hasPayableOwnOverride: boolean;
  hasPayableInsuranceOverride: boolean;
}

export interface TravelPostingTotals {
  premium: Decimal;
  commissionAmount: Decimal;
  payableOwn: Decimal;
  loading: Decimal;
  payableInsurance: Decimal;
}

function dec(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") return new Decimal(0);
  try {
    const d = new Decimal(value);
    return d.isFinite() ? d : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

function override(value: string | number | null | undefined): Decimal | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  return dec(value);
}

export function calculateTravelRowFinancials(
  input: TravelRowFinancialInput,
): TravelRowFinancials {
  const premium = Decimal.max(0, dec(input.premium));
  const pct = Decimal.max(0, dec(input.commissionPercentage));
  const commissionAmount = premium.times(pct).div(100);
  const computedPayableOwn = premium.minus(commissionAmount);
  const ownOverride = override(input.payableOwn);
  const insuranceOverride = override(input.payableInsurance);
  const payableOwn = ownOverride ?? computedPayableOwn;
  const computedPayableInsurance = premium.minus(
    premium.times(TRAVEL_INSURANCE_PREMIUM_RATE),
  );
  const payableInsurance = insuranceOverride ?? computedPayableInsurance;
  const loading = payableOwn.minus(payableInsurance);

  return {
    premium,
    commissionAmount,
    payableOwn,
    loading,
    payableInsurance,
    hasPayableOwnOverride: ownOverride !== null,
    hasPayableInsuranceOverride: insuranceOverride !== null,
  };
}

export function summarizeTravelRows(rows: TravelRowFinancialInput[]): TravelPostingTotals {
  return rows.reduce<TravelPostingTotals>(
    (acc, row) => {
      const f = calculateTravelRowFinancials(row);
      return {
        premium: acc.premium.plus(f.premium),
        commissionAmount: acc.commissionAmount.plus(f.commissionAmount),
        payableOwn: acc.payableOwn.plus(f.payableOwn),
        loading: acc.loading.plus(f.loading),
        payableInsurance: acc.payableInsurance.plus(f.payableInsurance),
      };
    },
    {
      premium: new Decimal(0),
      commissionAmount: new Decimal(0),
      payableOwn: new Decimal(0),
      loading: new Decimal(0),
      payableInsurance: new Decimal(0),
    },
  );
}

/** Whole-rupee comparison used by the posting balance trigger. */
export function roundWholeRupees(value: Decimal): Decimal {
  return value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
}

export function isTravelPostingMatched(
  payableOwnTotal: Decimal,
  totalTransferred: Decimal,
  totalPostingAmount?: Decimal | null,
): boolean {
  const a = roundWholeRupees(payableOwnTotal);
  const b = roundWholeRupees(totalTransferred);
  if (!a.eq(b)) return false;
  if (totalPostingAmount !== null && totalPostingAmount !== undefined) {
    return a.eq(roundWholeRupees(totalPostingAmount));
  }
  return true;
}
