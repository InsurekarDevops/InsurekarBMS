import { describe, expect, it } from "vitest";
import { formatCompactAmount, formatCompactAxis } from "@/lib/format";

describe("formatCompactAmount", () => {
  it("keeps magnitudes under 1,000 as rounded integers", () => {
    expect(formatCompactAmount(0)).toBe("0");
    expect(formatCompactAmount(42)).toBe("42");
    expect(formatCompactAmount(999.6)).toBe("1000");
  });

  it("uses K and M suffixes", () => {
    expect(formatCompactAmount(1_000)).toBe("1K");
    expect(formatCompactAmount(1_250_000)).toBe("1.3M");
  });

  it("can blank zeros for chart tooltips", () => {
    expect(formatCompactAmount(0, true)).toBe("");
    expect(formatCompactAmount(0)).toBe("0");
  });
});

describe("formatCompactAxis", () => {
  it("never rounds sub-1,000 ticks and always prints zero", () => {
    expect(formatCompactAxis(0)).toBe("0");
    expect(formatCompactAxis(999.6)).toBe("999.6");
    expect(formatCompactAxis(2_500_000)).toBe("2.5M");
  });
});
