import Decimal from "decimal.js";
import { deriveTaggedPeriod, normalizeTaggedDate, type TaggedPeriod } from "@/lib/tagged-period";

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

/**
 * What the client owes for this instalment. Paid amount/payable always come
 * from net premium; gross premium is only used for commission/tagged premium.
 * Falls back to gross only when a legacy row carries no net figure at all.
 */
export function installmentDue(row: InstallmentPaymentInput): Decimal {
  for (const value of [row.amount, row.netPremium, row.grossPremium]) {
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

/**
 * The paid figure to store for a row: an explicit amount wins; otherwise a row
 * flagged `paid` is collected in full. Storing 0 for a paid row (which is what
 * the status dropdown used to send) made the next read derive "due" again, so
 * the collection only showed after the amount was retyped by hand.
 */
export function resolvePaidAmount(row: InstallmentPaymentInput): Decimal {
  const raw = row.paidAmount == null ? "" : String(row.paidAmount).trim();
  const explicit = raw ? new Decimal(raw) : new Decimal(0);
  if (explicit.gt(0)) return explicit;
  return row.paymentStatus === "paid" ? installmentDue(row) : new Decimal(0);
}

/**
 * Per-instalment collection evidence (method, references, proof, remarks).
 *
 * `undefined` means the submitted row did not carry the field at all (an older
 * payload), so the stored value is kept; `""` is the user clearing it. The plan
 * save deletes and re-inserts rows, so this is what stops evidence being wiped
 * on every save.
 */
export function mergeInstallmentEvidence(
  next: string | null | undefined,
  previous: string | null | undefined,
): string | null {
  if (next === undefined) return previous ?? null;
  if (next === null) return null;
  const trimmed = next.trim();
  return trimmed ? trimmed : null;
}

/**
 * The method / reference to book against Accounts for a plan save: the highest
 * instalment that actually recorded one, so the ledger shows what the user
 * typed on the row instead of a guess from the deal header.
 */
export function latestCollectionEvidence<
  T extends {
    paymentMode?: string | null;
    transactionReference?: string | null;
    installmentNumber?: number;
  },
>(rows: T[]): { paymentMode: string | null; transactionReference: string | null } {
  const withEvidence = rows
    .filter((row) => row.paymentMode || row.transactionReference)
    .sort((a, b) => (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0));
  const last = withEvidence[withEvidence.length - 1];
  return {
    paymentMode: last?.paymentMode ?? null,
    transactionReference: last?.transactionReference ?? null,
  };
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

/** Total premium that falls due across a plan. */
export function planDueTotal(rows: readonly InstallmentPaymentInput[]): Decimal {
  return rows.reduce((sum, row) => sum.plus(installmentDue(row)), new Decimal(0));
}

/**
 * Collected share of a plan as a 0..1 ratio. Deals without instalments are
 * single-payment deals and count as fully collected (ratio 1); a plan whose
 * rows carry no premium due contributes nothing (ratio 0).
 */
export function planCollectedRatio(rows: readonly InstallmentPaymentInput[]): Decimal {
  if (rows.length === 0) return new Decimal(1);
  const due = planDueTotal(rows);
  if (due.lte(0)) return new Decimal(0);
  return Decimal.min(1, planCollectedTotal(rows).div(due));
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
 * Resolved paid date and derived tag for an instalment, as persisted by the
 * create/save actions.
 */
export interface ResolvedInstallmentPaidPeriod extends TaggedPeriod {
  paidDate: string | null;
}

/**
 * Server-authoritative payment date/tag resolution for an instalment.
 *
 * Tagged month/year always come from the paid date; client-supplied tags are
 * never trusted. A fully paid row without a real payment date is rejected
 * instead of being silently stamped with today's date.
 */
export function resolveInstallmentPaidPeriod(input: {
  paidDate?: string | null;
  isPaid: boolean;
  installmentNumber?: number | null;
}): ResolvedInstallmentPaidPeriod {
  const label = input.installmentNumber
    ? `Instalment ${input.installmentNumber}`
    : "Instalment";
  const raw = typeof input.paidDate === "string" ? input.paidDate.trim() : "";
  const paidDate = normalizeTaggedDate(raw);
  if (raw && !paidDate) {
    throw new Error(`Validation: ${label} has an invalid Paid Date.`);
  }
  if (input.isPaid && !paidDate) {
    throw new Error(
      `Validation: ${label} is marked Paid but has no Paid Date. Enter the payment date.`,
    );
  }
  const tagged = input.isPaid
    ? deriveTaggedPeriod(paidDate)
    : { taggedMonth: null, taggedYear: null };
  return { paidDate: paidDate ?? null, ...tagged };
}

/**
 * Resolves the tag stored on an instalment row.
 *
 * A tag explicitly chosen by the user is authoritative and marked
 * `taggedManually`; an untouched tag is derived from the paid date so it keeps
 * following payment-date corrections. Unpaid/partial rows are never tagged.
 */
export function resolveInstallmentTag(input: {
  isPaid: boolean;
  /** Tag derived from the paid date (null when unpaid). */
  derived: TaggedPeriod;
  taggedMonth?: number | null;
  taggedYear?: number | null;
  taggedManually?: boolean | null;
  /** Previously stored row tag, used when an older client omits the flag. */
  previous?: {
    taggedMonth?: number | null;
    taggedYear?: number | null;
    taggedManually?: boolean | null;
  } | null;
}): TaggedPeriod & { taggedManually: boolean } {
  if (!input.isPaid) {
    return { taggedMonth: null, taggedYear: null, taggedManually: false };
  }
  const hasExplicit =
    input.taggedMonth !== undefined &&
    input.taggedMonth !== null &&
    input.taggedYear !== undefined &&
    input.taggedYear !== null;
  if (!hasExplicit) {
    return { ...input.derived, taggedManually: false };
  }

  let manual: boolean;
  if (typeof input.taggedManually === "boolean") {
    manual = input.taggedManually;
  } else if (input.previous?.taggedManually === true) {
    manual = true;
  } else {
    // Older callers did not send the flag. Treat a submitted tag that differs
    // from the paid-date month as an intentional manual override, but keep
    // same-month tags auto-updating when the paid date changes.
    manual =
      input.taggedMonth !== input.derived.taggedMonth ||
      input.taggedYear !== input.derived.taggedYear;
  }

  if (!manual) {
    return { ...input.derived, taggedManually: false };
  }
  return {
    taggedMonth: input.taggedMonth as number,
    taggedYear: input.taggedYear as number,
    taggedManually: true,
  };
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

export interface SubLeadInstallmentInput extends InstallmentPaymentInput {
  id?: string;
  installmentNumber?: number | null;
  taggedMonth?: number | null;
  taggedYear?: number | null;
}

export interface ProjectedInstallmentSlice<T extends SubLeadInstallmentInput> {
  installment: T;
  installmentNumber: number;
  totalInstallments: number;
  label: string;
  collected: Decimal;
  ratio: Decimal;
  taggedYear: number | null;
  taggedMonth: number | null;
  effectiveDateIso: string | null;
}

/**
 * Projects an installment plan into per-paid-installment "sub-lead" slices.
 * Only paid/partial installments (`installmentCollected > 0`) are emitted;
 * unpaid installments are excluded so unpaid amounts are never tagged.
 */
export function projectPaidInstallmentSlices<T extends SubLeadInstallmentInput>(
  rows: readonly T[],
): ProjectedInstallmentSlice<T>[] {
  if (rows.length === 0) return [];
  const dueTotal = planDueTotal(rows);
  if (dueTotal.lte(0)) return [];

  const totalInstallments = rows.length;
  const sorted = rows
    .slice()
    .sort((a, b) => (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0));

  const slices: ProjectedInstallmentSlice<T>[] = [];
  sorted.forEach((inst, idx) => {
    const collected = installmentCollected(inst);
    if (collected.lte(0)) return;
    const installmentNumber = inst.installmentNumber ?? idx + 1;
    const ratio = Decimal.min(1, collected.div(dueTotal));
    const derived = deriveTaggedPeriod(inst.paidDate);
    const taggedYear = inst.taggedYear ?? derived.taggedYear;
    const taggedMonth = inst.taggedMonth ?? derived.taggedMonth;
    const effectiveDateIso =
      taggedYear && taggedMonth
        ? `${taggedYear}-${String(taggedMonth).padStart(2, "0")}-01`
        : normalizeTaggedDate(inst.paidDate) ?? null;

    slices.push({
      installment: inst,
      installmentNumber,
      totalInstallments,
      label: `Inst ${installmentNumber}/${totalInstallments}`,
      collected,
      ratio,
      taggedYear,
      taggedMonth,
      effectiveDateIso,
    });
  });

  return slices;
}
