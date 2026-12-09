import { describe, expect, it, vi } from "vitest";
import { isTransientDbError, withDbRetry } from "@/db";

describe("isTransientDbError", () => {
  it("recognises Supavisor connect timeouts, including wrapped causes", () => {
    expect(isTransientDbError({ code: "CONNECT_TIMEOUT" })).toBe(true);
    const wrapped = new Error("Failed query", {
      cause: { code: "CONNECT_TIMEOUT", message: "write CONNECT_TIMEOUT" },
    });
    expect(isTransientDbError(wrapped)).toBe(true);
  });

  it("detects connection reset messages", () => {
    expect(isTransientDbError(new Error("write ECONNRESET"))).toBe(true);
    expect(isTransientDbError(new Error("Connection terminated unexpectedly"))).toBe(true);
  });

  it("does not treat validation or constraint errors as transient", () => {
    expect(isTransientDbError(new Error("Validation: Use YYYY-MM-DD"))).toBe(false);
    expect(isTransientDbError({ code: "23505" })).toBe(false);
    expect(isTransientDbError(null)).toBe(false);
  });
});

describe("withDbRetry", () => {
  it("retries a transient failure and returns the eventual result", async () => {
    let calls = 0;
    const result = await withDbRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw { code: "CONNECT_TIMEOUT" };
        return "ok";
      },
      { baseDelayMs: 1 },
    );

    expect(result).toBe("ok");
    expect(calls).toBe(3);
  });

  it("rethrows non-transient errors without retrying", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("Validation: bad input"));

    await expect(withDbRetry(fn, { baseDelayMs: 1 })).rejects.toThrow("Validation: bad input");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("gives up after the configured attempt count", async () => {
    const fn = vi.fn().mockRejectedValue({ code: "CONNECT_TIMEOUT" });

    await expect(withDbRetry(fn, { attempts: 2, baseDelayMs: 1 })).rejects.toEqual({
      code: "CONNECT_TIMEOUT",
    });
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
