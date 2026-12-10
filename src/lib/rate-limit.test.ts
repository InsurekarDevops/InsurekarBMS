import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { hit, resetRateLimits } from "./rate-limit";

describe("rate limit", () => {
  it("allows up to the limit then blocks with a retry hint", () => {
    resetRateLimits();
    for (let i = 0; i < 3; i += 1) {
      expect(hit("k", 3, 60_000).ok).toBe(true);
    }
    const blocked = hit("k", 3, 60_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
  });

  it("counts keys independently", () => {
    resetRateLimits();
    expect(hit("a", 1, 60_000).ok).toBe(true);
    expect(hit("a", 1, 60_000).ok).toBe(false);
    expect(hit("b", 1, 60_000).ok).toBe(true);
  });

  it("treats a non-positive limit as unlimited instead of blocking everything", () => {
    resetRateLimits();
    expect(hit("c", 0, 60_000).ok).toBe(true);
    expect(hit("c", -5, 60_000).ok).toBe(true);
  });
});
