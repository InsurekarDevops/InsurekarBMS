import Decimal from "decimal.js";

const CURRENCY_PREFIX = /^(rs\.?|pkr)/i;

/**
 * Canonical money normalization shared by client payloads and server schemas.
 *
 * Humans type amounts like "1,000", "PKR 1 000.50", "Rs. 123." or paste values
 * with stray separators. Strip presentation characters while keeping a leading
 * minus sign so the validator can reject it with a field-specific message
 * instead of silently turning a negative into a positive amount.
 */
export function normalizeMoneyString(value: unknown): unknown {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value !== "string") return value;

  let raw = value.trim();
  if (!raw) return "";

  let negative = raw.startsWith("-");
  raw = raw.replace(/[,\s]/g, "");
  while (CURRENCY_PREFIX.test(raw)) {
    raw = raw.replace(CURRENCY_PREFIX, "");
  }
  if (raw.startsWith("-")) {
    negative = true;
    raw = raw.slice(1);
  }

  let cleaned = raw.replace(/[^\d.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot !== -1) {
    cleaned = `${cleaned.slice(0, firstDot + 1)}${cleaned.slice(firstDot + 1).replace(/\./g, "")}`;
  }
  if (cleaned.endsWith(".")) cleaned = cleaned.slice(0, -1);
  if (cleaned.startsWith(".")) cleaned = `0${cleaned}`;

  return `${negative ? "-" : ""}${cleaned}`;
}

/**
 * Normalize a form value for submission. Blank values fall back only where the
 * caller has explicitly provided a fallback (usually "0" for optional fields).
 */
export function normalizeMoneyForSubmit(value: unknown, fallback = "0"): string {
  const normalized = normalizeMoneyString(value);
  if (typeof normalized !== "string") return fallback;
  const trimmed = normalized.trim();
  return trimmed === "" ? fallback : trimmed;
}

/** Parse a non-negative money string with at most `maxDecimals` places. */
export function parseMoneyAmount(value: unknown, maxDecimals = 4): Decimal | null {
  const normalized = normalizeMoneyString(value);
  if (typeof normalized !== "string") return null;
  const trimmed = normalized.trim();
  if (!trimmed || trimmed.startsWith("-")) return null;
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const decimals = trimmed.includes(".") ? trimmed.split(".")[1].length : 0;
  if (decimals > maxDecimals) return null;
  try {
    const amount = new Decimal(trimmed);
    return amount.isFinite() && amount.gte(0) ? amount : null;
  } catch {
    return null;
  }
}

export function isValidMoneyAmount(value: unknown, maxDecimals = 4): boolean {
  return parseMoneyAmount(value, maxDecimals) !== null;
}

/** Decimal-safe total for bulk rows, fixed to `decimals` places ("0.30"). */
export function sumMoneyStrings(values: ReadonlyArray<unknown>, decimals = 2): string {
  const total = values.reduce<Decimal>((sum, value) => {
    const amount = parseMoneyAmount(value, 10);
    return amount ? sum.plus(amount) : sum;
  }, new Decimal(0));
  return total.toDecimalPlaces(decimals).toFixed(decimals);
}
