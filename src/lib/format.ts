import Decimal from "decimal.js";

export const fmtPKR = (n: number | null | undefined) => {
  const v = Number(n ?? 0);
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(v);
};

export const fmtNum = (n: number | null | undefined, d = 2) => {
  const v = Number(n ?? 0);
  return new Intl.NumberFormat("en-PK", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  }).format(v);
};

export const fmtPct = (n: number | null | undefined, d = 2) => `${fmtNum(n, d)}%`;

/**
 * Normalizes money typed by a human ("1,000", "PKR 1 000.50", "12.5%") into
 * the canonical Decimal string the Zod money schemas accept. Grouping
 * separators, currency prefixes and stray characters are stripped as the user
 * types so the live preview never collapses to zero.
 */
export function sanitizeMoneyInput(value: string): string {
  return value
    .replace(/[,\s]/g, "")
    .replace(/^(rs\.?|pkr)/i, "")
    .replace(/[^\d.]/g, "")
    .replace(/(\..*)\./g, "$1");
}

/**
 * Achievement % rounded to 2dp; a non-positive target yields 0 instead of
 * Infinity. Decimal.js keeps the money math drift-free (AGENTS.md Bug #2).
 */
export function achievementPercent(
  achieved: string | number | null,
  target: string | number | null,
): number {
  const targetAmount = new Decimal(target ?? 0);
  if (targetAmount.lte(0)) return 0;
  return new Decimal(achieved ?? 0).div(targetAmount).times(100).toDecimalPlaces(2).toNumber();
}

/**
 * Compact magnitude for charts and KPI chips: `1_250_000` -> `"1.3M"`.
 *
 * `emptyZero` is for tooltips, where a zero series reads better as a blank
 * cell than as "0". Chart callbacks pass extra arguments (name, index, …), so
 * always call this through a one-argument arrow — `formatter={formatCompactAmount}`
 * would receive the series name as `emptyZero`.
 */
export function formatCompactAmount(value: number, emptyZero = false): string {
  if (value === 0) return emptyZero ? "" : "0";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(0)}K`;
  return String(Math.round(value));
}

/** Axis ticks: same scale words, but sub-1000 values are not rounded. */
export function formatCompactAxis(value: number): string {
  if (value === 0) return "0";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(0)}K`;
  return String(value);
}

export const fmtDate = (d: string | Date | null | undefined) => {
  if (!d) return "—";
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Karachi",
  });
};

/**
 * Normalizes any date value into the plain `yyyy-MM-dd` string the forms and
 * `<DateField>` expect. Returns `""` for empty or invalid input.
 *
 * The PostgreSQL driver returns `date` columns as JS `Date` objects at UTC
 * midnight even though Drizzle types them as strings. Concatenating one of
 * those (`value + "T00:00:00"`) produced an "Invalid Date" and made
 * `date-fns.format()` throw, which took the whole deal page down. Values are
 * read in UTC so a server render and a browser render never disagree on the
 * day near midnight.
 */
export function toDateInput(value: string | Date | null | undefined): string {
  if (!value) return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, "0");
    const d = String(value.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const raw = String(value).trim();
  if (!raw) return "";
  const head = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (head) return `${head[1]}-${head[2]}-${head[3]}`;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  return toDateInput(parsed);
}

export const fmtDateTime = (d: string | Date | null | undefined) => {
  if (!d) return "—";
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toLocaleString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  });
};
