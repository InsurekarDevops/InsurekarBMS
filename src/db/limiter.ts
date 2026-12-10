/**
 * FIFO semaphore that caps how many database operations are in flight at once.
 *
 * This is not a nicety: `postgres.js` pipelines every query submitted while a
 * connection is still busy onto that same connection. Supavisor (Supabase's
 * pooler in transaction mode) stops answering those pipelined queries, so the
 * promise never settles. Measured against this project's database:
 *
 *   pool max = 5, 8 parallel queries -> never settles (20s+ probe, 300s
 *                                      `Task timed out` on Vercel)
 *   pool max = 5, 5 parallel queries -> 141ms warm, every round
 *   pool max = 1, 8 parallel queries -> never settles
 *
 * Any route that used `Promise.all` with more queries than the pool could serve
 * therefore deadlocked on the pooler instead of merely running slowly. Keeping
 * in-flight queries under the connection count removes the pipelining path.
 */
export function createQueryLimiter(maxConcurrency: number) {
  const limit = Math.max(1, Math.floor(maxConcurrency));
  let active = 0;
  const waiters: Array<() => void> = [];

  const acquire = () =>
    new Promise<void>((resolve) => {
      if (active < limit) {
        active += 1;
        resolve();
        return;
      }
      waiters.push(resolve);
    });

  const release = () => {
    active -= 1;
    const next = waiters.shift();
    if (next) {
      active += 1;
      next();
    }
  };

  return async function run<T>(operation: () => Promise<T>): Promise<T> {
    await acquire();
    try {
      return await operation();
    } finally {
      release();
    }
  };
}
