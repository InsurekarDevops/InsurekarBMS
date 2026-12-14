import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { safeActionHandler } from "./safe-action";

describe("safeActionHandler error surfacing", () => {
  it("passes through both spellings of a not-found domain error", async () => {
    await expect(
      safeActionHandler(async () => {
        throw new Error("Not Found: Invoice does not exist.");
      }),
    ).resolves.toEqual({ error: "Not Found: Invoice does not exist." });

    await expect(
      safeActionHandler(async () => {
        throw new Error("Not found: Deal not found or already deleted.");
      }),
    ).resolves.toEqual({ error: "Not found: Deal not found or already deleted." });
  });

  it("passes through guard errors without a support reference", async () => {
    for (const message of [
      "Forbidden: Access denied.",
      "Unauthorized: Authentication required",
      "Validation: Valid email is required",
    ]) {
      const result = await safeActionHandler(async () => {
        throw new Error(message);
      });
      expect(result.error).toBe(message);
      expect(result.error).not.toContain("Ref:");
    }
  });

  it("still hides unexpected driver errors behind a reference", async () => {
    const result = await safeActionHandler(async () => {
      throw new Error("connection terminated unexpectedly");
    });
    expect(result.error).toContain("unexpected error occurred");
    expect(result.error).toContain("Ref:");
  });

  it("surfaces specific messages for Drizzle-wrapped Postgres FK errors and ZodErrors", async () => {
    const fkErr = Object.assign(new Error("Failed query: delete from clients"), {
      cause: {
        code: "23503",
        table_name: "deals",
        detail: 'Key (id)=(123) is still referenced from table "deals".',
      },
    });
    const fkRes = await safeActionHandler(async () => {
      throw fkErr;
    });
    expect(fkRes.error).toBe("Cannot delete: record is still linked to deals.");

    const zodErr = Object.assign(new Error("ZodError"), {
      name: "ZodError",
      issues: [{ message: "Validation: Client phone is required" }],
    });
    const zodRes = await safeActionHandler(async () => {
      throw zodErr;
    });
    expect(zodRes.error).toBe("Validation: Client phone is required");
  });
});
