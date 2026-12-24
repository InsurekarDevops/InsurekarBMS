import { describe, expect, it } from "vitest";
import {
  normalizeMoneyForSubmit,
  normalizeMoneyString,
  parseMoneyAmount,
  sumMoneyStrings,
} from "@/lib/money";
import { moneyField, optionalMoneyField } from "@/lib/money-validation";
import { CreateUnderwritingRequestSchema } from "@/lib/underwriting-validation";

describe("money normalization", () => {
  it("accepts grouped and currency-prefixed inputs", () => {
    expect(normalizeMoneyString("1,000")).toBe("1000");
    expect(normalizeMoneyString("PKR 1,000")).toBe("1000");
    expect(normalizeMoneyString("Rs. 1 234.50")).toBe("1234.50");
  });

  it("handles trailing dots and stray extra dots", () => {
    expect(normalizeMoneyString("123.")).toBe("123");
    expect(normalizeMoneyString("1.2.3")).toBe("1.23");
    expect(moneyField("Gross Premium").parse("123.")).toBe("123");
  });

  it("keeps negative values visible to validation instead of silently making them positive", () => {
    expect(normalizeMoneyString("-100")).toBe("-100");
    expect(parseMoneyAmount("-100")).toBeNull();
  });

  it("uses fallbacks only where requested", () => {
    expect(normalizeMoneyForSubmit("")).toBe("0");
    expect(normalizeMoneyForSubmit("", "")).toBe("");
    expect(normalizeMoneyForSubmit("PKR 1,000")).toBe("1000");
  });
});

describe("moneyField", () => {
  const gross = moneyField("Gross Premium");

  it("passes grouped values through", () => {
    expect(gross.parse("1,000")).toBe("1000");
    expect(gross.parse("PKR 1,000")).toBe("1000");
  });

  it("names the field when a required value is blank or invalid", () => {
    const blank = gross.safeParse("");
    expect(blank.success).toBe(false);
    if (!blank.success) {
      expect(blank.error.issues[0]?.message).toBe("Validation: Gross Premium is required.");
    }

    const invalid = gross.safeParse("12.12345");
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(invalid.error.issues[0]?.message).toContain("Gross Premium");
      expect(invalid.error.issues[0]?.message).toContain("valid amount");
    }
  });

  it("rejects too many decimal places with a field-specific message", () => {
    const result = moneyField({ label: "Transfer Amount", maxDecimals: 2 }).safeParse("10.123");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain("Transfer Amount");
    }
  });

  it("converts blanks to 0 only for optional fields", () => {
    const optional = optionalMoneyField("Paid Amount");
    expect(optional.parse("")).toBe("0");
    expect(optional.parse(undefined)).toBe("0");
    expect(moneyField({ label: "Loading", optional: true }).parse("  ")).toBe("0");
    expect(gross.safeParse("").success).toBe(false);
  });
});

describe("sumMoneyStrings", () => {
  it("adds float-prone bulk rows without drift and returns fixed 2-decimal output", () => {
    expect(sumMoneyStrings(["0.1", "0.2"])).toBe("0.30");
    expect(sumMoneyStrings(["0.1", "0.2", "0.3"])).toBe("0.60");
  });

  it("handles formatted bulk inputs", () => {
    expect(sumMoneyStrings(["1,000", "PKR 500.50", "123."])).toBe("1623.50");
  });
});

describe("underwriting estimated premium validation", () => {
  const base = {
    clientId: "11111111-1111-4111-8111-111111111111",
    insuranceClass: "marine" as const,
    product: "Marine Cargo",
  };

  it("normalizes grouped, prefixed and trailing-dot premiums", () => {
    expect(
      CreateUnderwritingRequestSchema.parse({ ...base, estimatedPremium: "1,000" })
        .estimatedPremium,
    ).toBe("1000");
    expect(
      CreateUnderwritingRequestSchema.parse({ ...base, estimatedPremium: "PKR 1,000" })
        .estimatedPremium,
    ).toBe("1000");
    expect(
      CreateUnderwritingRequestSchema.parse({ ...base, estimatedPremium: "123." })
        .estimatedPremium,
    ).toBe("123");
  });

  it("reports the field name for blank or invalid underwriting premiums", () => {
    const blank = CreateUnderwritingRequestSchema.safeParse({ ...base, estimatedPremium: "" });
    expect(blank.success).toBe(false);
    if (!blank.success) {
      expect(blank.error.issues[0]?.message).toBe("Validation: Estimated Premium is required.");
    }

    const invalid = CreateUnderwritingRequestSchema.safeParse({
      ...base,
      estimatedPremium: "hello",
    });
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(invalid.error.issues[0]?.message).toContain("Estimated Premium");
    }
  });
});
