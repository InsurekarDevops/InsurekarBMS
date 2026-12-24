import { z } from "zod";
import { normalizeMoneyString, parseMoneyAmount } from "@/lib/money";

export interface MoneyFieldOptions {
  /** Human label shown in validation errors (e.g. "Gross Premium"). */
  label: string;
  /**
   * Optional fields accept undefined/null/blank. Blank values resolve to the
   * fallback ("0" unless `blankValue` overrides it).
   */
  optional?: boolean;
  /** Same optional-blank behavior as `optional`, kept for `.default("0")` parity. */
  defaultValue?: string;
  /** Override what blank/missing optional input becomes (defaults to "0"). */
  blankValue?: string;
  /** Maximum digits allowed after the decimal point (default 4). */
  maxDecimals?: number;
}

const labelFor = (options: MoneyFieldOptions | string): string =>
  typeof options === "string" ? options : options.label;

/**
 * Shared server-side money field schema.
 *
 * Normalizes grouped / currency-prefixed / trailing-dot input first, then
 * validates with Decimal.js and reports a field-specific message instead of a
 * generic "Invalid currency format".
 */
export function moneyField(options: MoneyFieldOptions | string) {
  const opts: MoneyFieldOptions = typeof options === "string" ? { label: options } : options;
  const { label, optional = false, defaultValue, blankValue, maxDecimals = 4 } = opts;
  const acceptsBlank = optional || defaultValue !== undefined;
  const fallback = blankValue ?? defaultValue ?? "0";

  return z.preprocess(
    (value) => {
      if (value === undefined || value === null) {
        return acceptsBlank ? fallback : "";
      }
      const normalized = normalizeMoneyString(value);
      if (acceptsBlank && (normalized === "" || normalized === null || normalized === undefined)) {
        return fallback;
      }
      return typeof normalized === "string" ? normalized : String(normalized ?? "");
    },
    z.string().superRefine((value, ctx) => {
      if (value.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Validation: ${label} is required.`,
        });
        return;
      }
      if (parseMoneyAmount(value, maxDecimals) === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Validation: ${label} must be a valid amount (numbers only, up to ${maxDecimals} decimal places).`,
        });
      }
    }),
  );
}

/** Convenience for optional money fields that resolve blank input to "0". */
export function optionalMoneyField(label: string, options: Omit<MoneyFieldOptions, "label" | "optional"> = {}) {
  return moneyField({ label, optional: true, ...options });
}

export { labelFor };
