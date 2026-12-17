import Decimal from "decimal.js";
import { achievementPercent } from "@/lib/format";

/** numeric(14,2) allows 12 integer digits + 2 decimals. */
export const MAX_TARGET_AMOUNT = "999999999999.99";

export interface MonthlyTargetSplit {
  /** First day of the month, matching `user_targets.period_month`. */
  periodMonth: string;
  targetAmount: string;
}

/**
 * Splits an employee's yearly target into 12 monthly `user_targets` rows.
 * The per-month share is rounded down to paisa and the remaining paisa goes
 * to the last month so the 12 rows always add up to the yearly target exactly.
 */
export function splitYearlyTargetAcrossMonths(
  year: number,
  yearlyTarget: string | number,
): MonthlyTargetSplit[] {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error("Validation: Target year must be a valid year.");
  }

  let total: Decimal;
  try {
    total = new Decimal(yearlyTarget ?? 0);
  } catch {
    throw new Error("Validation: Yearly target must be a valid amount.");
  }
  if (!total.isFinite() || total.lt(0)) {
    throw new Error("Validation: Yearly target must be a non-negative amount.");
  }
  if (total.gt(MAX_TARGET_AMOUNT)) {
    throw new Error("Validation: Yearly target amount is too large.");
  }

  const rounded = total.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const monthly = rounded.div(12).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const lastMonth = rounded.minus(monthly.times(11));

  return Array.from({ length: 12 }, (_, index) => ({
    periodMonth: `${year}-${String(index + 1).padStart(2, "0")}-01`,
    targetAmount: (index === 11 ? lastMonth : monthly).toFixed(2),
  }));
}

export interface PendingTargetSummary {
  pending: string;
  percent: number;
  isPending: boolean;
}

/** Pending/unachieved portion of a target with Decimal.js precision. */
export function computePendingTarget(
  targetAmount: string | number | null | undefined,
  achieved: string | number | null | undefined,
): PendingTargetSummary {
  const target = new Decimal(targetAmount ?? 0);
  const done = new Decimal(achieved ?? 0);
  const pending = Decimal.max(0, target.minus(done)).toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  return {
    pending: pending.toFixed(2),
    percent: achievementPercent(done.toFixed(2), target.toFixed(2)),
    isPending: target.gt(0) && pending.gt(0),
  };
}
