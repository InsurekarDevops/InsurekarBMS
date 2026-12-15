import { describe, expect, it } from "vitest";
import { formatCompactAmount, formatCompactAxis, toDateInput } from "@/lib/format";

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

describe("toDateInput", () => {
  it("formats a driver-returned Date as yyyy-MM-dd", () => {
    // postgres.js hands `date` columns back as Date at UTC midnight.
    expect(toDateInput(new Date("2026-12-03T00:00:00.000Z"))).toBe("2026-12-03");
  });

  it("passes ISO strings and timestamps through", () => {
    expect(toDateInput("2026-12-03")).toBe("2026-12-03");
    expect(toDateInput("2026-12-03T18:40:03.237Z")).toBe("2026-12-03");
  });

  it("returns an empty string for blank or unusable values", () => {
    // "" and Invalid Date previously produced `new Date(x + "T00:00:00")`,
    // which threw inside date-fns and took the whole route down.
    expect(toDateInput(null)).toBe("");
    expect(toDateInput(undefined)).toBe("");
    expect(toDateInput("")).toBe("");
    expect(toDateInput(new Date("nope"))).toBe("");
  });

  it("never shifts the calendar day near midnight", () => {
    expect(toDateInput(new Date("2026-12-03T23:30:00.000Z"))).toBe("2026-12-03");
  });
});
