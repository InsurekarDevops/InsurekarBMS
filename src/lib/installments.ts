import Decimal from "decimal.js";

/**
 * One definition of "paid" for deal instalments.
 *
 * Three different rules used to coexist: the plan summary counted only rows
 * flagged `payment_status = 'paid'` (so partial payments vanished from
 * "Collected"), the save action stored a partial as `due` with a paid amount,
 * and the dashboard treated any paid amount as fully paid. Every screen now
 * derives paid / partial / outstanding from the same helpers below.
 */
export interface InstallmentPaymentInput {
  /** Premium that falls due for this instalment. */
  amount?: string | number | null;
  grossPremium?: string | number | null;
  netPremium?: string | number | null;
  paidAmount?: string | number | null;
  paymentStatus?: string | null;
  /** When the money came in (YYYY-MM-DD); optional, used for collection dates. */
  paidDate?: string | null;
}

/** What the client owes for this instalment (amount, else gross, else net). */
export function installmentDue(row: InstallmentPaymentInput): Decimal {
  for (const value of [row.amount, row.grossPremium, row.netPremium]) {
    const dec = new Decimal(value ?? 0);
    if (dec.gt(0)) return dec;
  }
  return new Decimal(0);
}

/**
 * What has actually been received. Amounts are capped at the amount due, and a
 * legacy row flagged paid without a paid figure counts as fully collected.
 */
export function installmentCollected(row: InstallmentPaymentInput): Decimal {
  const due = installmentDue(row);
  const paid = new Decimal(row.paidAmount ?? 0);
  if (paid.gt(0)) return Decimal.min(paid, due);
  return row.paymentStatus === "paid" ? due : new Decimal(0);
}

/** Still owed on this instalment. */
export function installmentOutstanding(row: InstallmentPaymentInput): Decimal {
  return Decimal.max(0, installmentDue(row).minus(installmentCollected(row)));
}

/** The status to store for this instalment. */
export function installmentPaymentState(row: InstallmentPaymentInput): "paid" | "partial" | "due" {
  const collected = installmentCollected(row);
  if (collected.lte(0)) return "due";
  return collected.gte(installmentDue(row)) ? "paid" : "partial";
}

/** Money actually received across a plan, capped per instalment. */
export function planCollectedTotal(rows: readonly InstallmentPaymentInput[]): Decimal {
  return rows.reduce((sum, row) => sum.plus(installmentCollected(row)), new Decimal(0));
}

/** Money still owed across a plan. */
export function planOutstandingTotal(rows: readonly InstallmentPaymentInput[]): Decimal {
  return rows.reduce((sum, row) => sum.plus(installmentOutstanding(row)), new Decimal(0));
}

/**
 * True only when the plan has at least one instalment and every one of them is
 * fully collected. A single paid period on a four-period plan is *not* paid.
 */
export function isPlanFullyPaid(rows: readonly InstallmentPaymentInput[]): boolean {
  return rows.length > 0 && rows.every((row) => installmentPaymentState(row) === "paid");
}

/**
 * The latest paid date in the plan (YYYY-MM-DD), used as the collection date
 * when the plan is settled automatically. Falls back to `null`.
 */
export function latestPaidDate(rows: readonly InstallmentPaymentInput[]): string | null {
  let latest: string | null = null;
  for (const row of rows) {
    const value = typeof row.paidDate === "string" ? row.paidDate.slice(0, 10) : null;
    if (!value) continue;
    if (!latest || value > latest) latest = value;
  }
  return latest;
}
