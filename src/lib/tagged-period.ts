const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface TaggedPeriod {
  taggedMonth: number | null;
  taggedYear: number | null;
}

/**
 * Returns the canonical `YYYY-MM-DD` date only when it is a real calendar date.
 * Shared by server writes and client displays so "tagged month" can never come
 * from a different date than the payment date.
 */
export function normalizeTaggedDate(value: string | null | undefined): string | null {
  const raw = typeof value === "string" ? value.trim() : "";
  const match = ISO_DATE.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return raw;
}

/** Derives tagged month (1-12) and year from a YYYY-MM-DD paidDate string. */
export function deriveTaggedPeriod(
  paidDate: string | null | undefined,
): TaggedPeriod {
  const normalized = normalizeTaggedDate(paidDate);
  if (!normalized) return { taggedMonth: null, taggedYear: null };
  const [year, month] = normalized.split("-").map(Number);
  return { taggedMonth: month, taggedYear: year };
}

/** Formats an explicit tagged month/year pair, or an empty placeholder. */
export function formatTaggedMonthYear(
  taggedMonth: number | null | undefined,
  taggedYear: number | null | undefined,
  empty = "—",
): string {
  if (
    !taggedMonth ||
    !taggedYear ||
    taggedMonth < 1 ||
    taggedMonth > 12 ||
    taggedYear < 2000 ||
    taggedYear > 2100
  ) {
    return empty;
  }
  return `${MONTH_LABELS[taggedMonth - 1]} ${taggedYear}`;
}

/**
 * Formats the stored tagged month/year when present, falling back to the
 * payment date for legacy rows that have no stored tag. Never re-derives a
 * month from the date while an explicit tag exists.
 */
export function formatStoredTaggedPeriod(
  taggedMonth: number | null | undefined,
  taggedYear: number | null | undefined,
  fallbackDate: string | null | undefined,
  empty = "—",
): string {
  if (taggedMonth && taggedYear) {
    return formatTaggedMonthYear(taggedMonth, taggedYear, empty);
  }
  return formatTaggedPeriod(fallbackDate, empty);
}

/** Formats the month/year label for a payment date, or an empty placeholder. */
export function formatTaggedPeriod(
  paidDate: string | null | undefined,
  empty = "—",
): string {
  const { taggedMonth, taggedYear } = deriveTaggedPeriod(paidDate);
  if (!taggedMonth || !taggedYear) return empty;
  return `${MONTH_LABELS[taggedMonth - 1]} ${taggedYear}`;
}
