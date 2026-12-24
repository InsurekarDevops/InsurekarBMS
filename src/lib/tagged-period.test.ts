import { describe, expect, it } from "vitest";
import {
  deriveTaggedPeriod,
  formatTaggedPeriod,
  normalizeTaggedDate,
} from "./tagged-period";

describe("tagged payment period", () => {
  it("normalizes real calendar dates only", () => {
    expect(normalizeTaggedDate(" 2026-06-30 ")).toBe("2026-06-30");
    expect(normalizeTaggedDate("2026-02-29")).toBeNull();
    expect(normalizeTaggedDate("2026-13-01")).toBeNull();
    expect(normalizeTaggedDate("30/06/2026")).toBeNull();
    expect(normalizeTaggedDate("")).toBeNull();
    expect(normalizeTaggedDate(null)).toBeNull();
  });

  it("derives the tag from the corrected payment date, not the due date", () => {
    expect(deriveTaggedPeriod("2026-06-30")).toEqual({
      taggedMonth: 6,
      taggedYear: 2026,
    });
    expect(deriveTaggedPeriod("2026-12-30")).toEqual({
      taggedMonth: 12,
      taggedYear: 2026,
    });
    expect(deriveTaggedPeriod("not-a-date")).toEqual({
      taggedMonth: null,
      taggedYear: null,
    });
  });

  it("formats the live tagged-month label for tables and summaries", () => {
    expect(formatTaggedPeriod("2026-06-30")).toBe("Jun 2026");
    expect(formatTaggedPeriod("")).toBe("—");
    expect(formatTaggedPeriod(null, "-")).toBe("-");
  });
});
