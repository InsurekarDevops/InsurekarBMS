import { describe, expect, it } from "vitest";
import { createQueryLimiter } from "./limiter";

describe("createQueryLimiter", () => {
  it("never runs more operations than the limit", async () => {
    const run = createQueryLimiter(3);
    let inFlight = 0;
    let peak = 0;

    await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        run(async () => {
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          await new Promise((resolve) => setTimeout(resolve, 2));
          inFlight -= 1;
          return index;
        }),
      ),
    );

    expect(peak).toBe(3);
    expect(inFlight).toBe(0);
  });

  it("preserves every result and keeps FIFO order", async () => {
    const run = createQueryLimiter(2);
    const order: number[] = [];

    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        run(async () => {
          order.push(index);
          return index * 10;
        }),
      ),
    );

    expect(results).toEqual([0, 10, 20, 30, 40, 50]);
    expect(order).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("releases the slot when an operation throws", async () => {
    const run = createQueryLimiter(1);

    await expect(
      run(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    await expect(run(async () => "still works")).resolves.toBe("still works");
  });

  it("treats a non-positive limit as one", async () => {
    const run = createQueryLimiter(0);
    let inFlight = 0;
    let peak = 0;

    await Promise.all(
      Array.from({ length: 4 }, () =>
        run(async () => {
          inFlight += 1;
          peak = Math.max(peak, inFlight);
          await new Promise((resolve) => setTimeout(resolve, 1));
          inFlight -= 1;
        }),
      ),
    );

    expect(peak).toBe(1);
  });
});
