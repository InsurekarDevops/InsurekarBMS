import { describe, expect, it } from "vitest";
import {
  IDLE_LIMIT_MS,
  WARNING_MS,
  evaluateIdleState,
} from "./SessionTimeout";

describe("SessionTimeout evaluateIdleState", () => {
  const base = 1_700_000_000_000;

  it("uses 15-minute idle limit and 60-second warning window", () => {
    expect(IDLE_LIMIT_MS).toBe(15 * 60 * 1000);
    expect(WARNING_MS).toBe(60 * 1000);
  });

  it("returns active before warning threshold", () => {
    expect(evaluateIdleState(base, base)).toEqual({
      status: "active",
      secondsLeft: 900,
    });
    expect(evaluateIdleState(base + 5 * 60 * 1000, base)).toEqual({
      status: "active",
      secondsLeft: 600,
    });
    expect(
      evaluateIdleState(base + (IDLE_LIMIT_MS - WARNING_MS - 1000), base),
    ).toEqual({
      status: "active",
      secondsLeft: 61,
    });
  });

  it("returns warning with countdown at and inside warning window", () => {
    expect(
      evaluateIdleState(base + (IDLE_LIMIT_MS - WARNING_MS), base),
    ).toEqual({
      status: "warning",
      secondsLeft: 60,
    });
    expect(evaluateIdleState(base + (14 * 60 + 30) * 1000, base)).toEqual({
      status: "warning",
      secondsLeft: 30,
    });
    expect(evaluateIdleState(base + (IDLE_LIMIT_MS - 800), base)).toEqual({
      status: "warning",
      secondsLeft: 1,
    });
  });

  it("returns expired at and past the 15-minute idle limit", () => {
    expect(evaluateIdleState(base + IDLE_LIMIT_MS, base)).toEqual({
      status: "expired",
      secondsLeft: 0,
    });
    expect(evaluateIdleState(base + 20 * 60 * 1000, base)).toEqual({
      status: "expired",
      secondsLeft: 0,
    });
  });

  it("treats negative clock delta safely as active", () => {
    expect(evaluateIdleState(base - 5000, base)).toEqual({
      status: "active",
      secondsLeft: 900,
    });
  });
});
