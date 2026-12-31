import { installmentCollected, type InstallmentPaymentInput } from "@/lib/installments";

export interface TagPeriodSelection {
  periodMode: "month" | "quarter";
  /** "all" or a 4-digit year string. */
  selectedYear: string;
  /** "all" or a 0-indexed month string ("0" = Jan .. "11" = Dec). */
  selectedMonth: string;
  /** "all" or "Q1".."Q4". */
  selectedQuarter: string;
}

export function isAllDatesSelection(selection: TagPeriodSelection): boolean {
  return (
    selection.selectedYear === "all" &&
    (selection.periodMode === "quarter"
      ? selection.selectedQuarter === "all"
      : selection.selectedMonth === "all")
  );
}

/**
 * Single source of truth for matching a tagged month/year (or fallback date)
 * against the Dashboard period filter. Explicit tags always win over dates.
 */
export function matchesSelectedTagPeriod(
  selection: TagPeriodSelection,
  taggedYear: number | null | undefined,
  taggedMonth: number | null | undefined,
  fallbackDateStr: string | null | undefined,
): boolean {
  if (isAllDatesSelection(selection)) return true;

  let y: number | null = taggedYear ?? null;
  let m: number | null = taggedMonth ?? null;
  if (!y || !m) {
    if (!fallbackDateStr) return false;
    const iso = fallbackDateStr.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      y = y ?? Number(iso.slice(0, 4));
      m = m ?? Number(iso.slice(5, 7));
    } else {
      const dt = new Date(fallbackDateStr);
      if (Number.isNaN(dt.getTime())) return false;
      y = y ?? dt.getFullYear();
      m = m ?? dt.getMonth() + 1;
    }
  }

  if (selection.selectedYear !== "all" && String(y) !== selection.selectedYear) {
    return false;
  }
  if (selection.periodMode === "quarter" && selection.selectedQuarter !== "all") {
    const q = Math.ceil(m / 3);
    if (`Q${q}` !== selection.selectedQuarter) return false;
  } else if (selection.periodMode !== "quarter" && selection.selectedMonth !== "all") {
    if (String(m - 1) !== selection.selectedMonth) return false;
  }
  return true;
}

export interface RoutableDealPeriod {
  taggedYear?: number | null;
  taggedMonth?: number | null;
  paymentReceiveDate?: string | null;
  createdAt: string;
}

export interface RoutableInstallmentPeriod extends InstallmentPaymentInput {
  dealId: string;
  taggedYear?: number | null;
  taggedMonth?: number | null;
  paidDate?: string | null;
}

/**
 * Decides whether a deal belongs to the selected Dashboard period.
 *
 * Precedence:
 *  - Deals with paid/partial instalments route by the instalment rows' stored
 *    tags (fallback: paid date). Each period can be tagged independently.
 *  - Deals with instalment rows but none collected route by the deal header tag
 *    when set, otherwise creation date.
 *  - Deals without instalment rows route by the deal header tag (fallback
 *    payment receive date, then creation date).
 */
export function dealMatchesSelectedPeriod(
  selection: TagPeriodSelection,
  deal: RoutableDealPeriod,
  dealInsts: readonly RoutableInstallmentPeriod[],
): boolean {
  if (isAllDatesSelection(selection)) return true;

  if (dealInsts.length > 0) {
    const paidInsts = dealInsts.filter((i) => installmentCollected(i).gt(0));
    if (paidInsts.length > 0) {
      return paidInsts.some((i) =>
        matchesSelectedTagPeriod(selection, i.taggedYear, i.taggedMonth, i.paidDate),
      );
    }
    if (deal.taggedYear && deal.taggedMonth) {
      return matchesSelectedTagPeriod(
        selection,
        deal.taggedYear,
        deal.taggedMonth,
        deal.createdAt,
      );
    }
    return matchesSelectedTagPeriod(selection, null, null, deal.createdAt);
  }

  return matchesSelectedTagPeriod(
    selection,
    deal.taggedYear,
    deal.taggedMonth,
    deal.paymentReceiveDate || deal.createdAt,
  );
}
