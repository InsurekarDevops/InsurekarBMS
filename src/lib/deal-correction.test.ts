import { describe, expect, it } from "vitest";
import { dealRecordFields } from "./deal-record-fields";
import {
  DEAL_CORRECTION_HANDLED_BY_EDIT_FORM,
  DEAL_CORRECTION_SYSTEM_OWNED,
  dealCorrectionFields,
  getDealCorrectionField,
  isCorrectableDealField,
  readDealCorrectionValues,
} from "./deal-correction";

describe("deal correction catalog", () => {
  const catalogKeys = new Set((dealRecordFields["deals"] ?? []).map((f) => f.key));

  it("only exposes fields that exist in the live-schema catalog", () => {
    for (const field of dealCorrectionFields) {
      expect(catalogKeys.has(field.key)).toBe(true);
    }
  });

  it("never exposes generated, audit or trigger-owned columns", () => {
    const blocked = new Set<string>([
      ...DEAL_CORRECTION_SYSTEM_OWNED,
      ...DEAL_CORRECTION_HANDLED_BY_EDIT_FORM,
    ]);
    for (const field of dealCorrectionFields) {
      expect(blocked.has(field.key)).toBe(false);
    }
    expect(isCorrectableDealField("gross_premium")).toBe(false);
    expect(isCorrectableDealField("b2b_tax_amount")).toBe(false);
    expect(isCorrectableDealField("deal_number")).toBe(false);
    expect(isCorrectableDealField("not_a_column")).toBe(false);
  });

  it("exposes the settlement, B2B and underwriting metadata", () => {
    const keys = dealCorrectionFields.map((f) => f.key);
    expect(keys).toContain("underwritten_premium");
    expect(keys).toContain("payment_receive_date");
    expect(keys).toContain("b2b_transfer_status");
    expect(keys).toContain("b2b_tax_rate");
  });

  it("describes every select with usable options", () => {
    for (const field of dealCorrectionFields.filter((f) => f.type === "select")) {
      expect(field.options?.length ?? 0).toBeGreaterThan(1);
    }
  });

  it("reads stored values for the dialog, including dates", () => {
    const values = readDealCorrectionValues({
      underwritten_premium: "400000.00",
      payment_receive_date: new Date("2026-03-15T00:00:00.000Z"),
      b2b_tax_deduct: true,
      b2b_taker_name: null,
    });
    expect(values.underwritten_premium).toBe("400000.00");
    expect(values.payment_receive_date).toBe("2026-03-15");
    expect(values.b2b_tax_deduct).toBe("true");
    expect(values.b2b_taker_name).toBe("");
  });

  it("returns metadata by key", () => {
    expect(getDealCorrectionField("payment_schedule")?.type).toBe("select");
    expect(getDealCorrectionField("gross_premium")).toBeUndefined();
  });
});
