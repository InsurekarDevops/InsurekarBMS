import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { createQueryLimiter } from "./limiter";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString && process.env.NODE_ENV !== "test") {
  console.warn("[db] DATABASE_URL is not configured yet.");
}

/**
 * Pooled PostgreSQL client configured for Supavisor / PgBouncer transaction mode (port 6543).
 * `prepare: false` is required for transaction pooling.
 *
 * Supavisor intermittently refuses brand-new client connections with
 * "write CONNECT_TIMEOUT" when a burst of sockets is negotiated (common in
 * `next dev`, where every route handler worker opens its own pool). We keep the
 * per-process pool small, hold connections open longer so they are reused
 * instead of re-negotiated, and retry transient connection errors (see
 * `withDbRetry`). Without this, a single failed handshake surfaced as an auth
 * failure in `requireSession` and knocked the user back to /sign-in.
 */
const globalForDb = globalThis as unknown as {
  pgClient: ReturnType<typeof postgres> | undefined;
};

const configuredPoolMax = Number(process.env.DB_POOL_MAX);
const defaultPoolMax = process.env.NODE_ENV === "production" ? 5 : 3;
const poolMax =
  Number.isFinite(configuredPoolMax) && configuredPoolMax > 0
    ? Math.floor(configuredPoolMax)
    : defaultPoolMax;

export const pgClient =
  globalForDb.pgClient ??
  postgres(connectionString ?? "postgresql://localhost:5432/postgres", {
    prepare: false,
    fetch_types: false,
    max: poolMax,
    // Keep idle sockets for a minute so repeated page loads reuse the pooler
    // connection instead of paying for a fresh TLS/startup handshake.
    idle_timeout: 60,
    connect_timeout: 30,
    max_lifetime: 60 * 30,
    onnotice: () => undefined,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.pgClient = pgClient;
}

/**
 * FIFO semaphore that caps how many database operations are in flight at once.
 *
 * See `src/db/limiter.ts` for the measured Supavisor/postgres.js pipelining
 * failure this guards against.
 */
const limitQuery = createQueryLimiter(poolMax);

const PATCHED = Symbol.for("insurekar.pgClient.gated");
type PatchableClient = typeof pgClient & { [PATCHED]?: boolean };

/**
 * Wraps the driver so at most `poolMax` queries are in flight per process, and
 * so a transaction (which holds one connection for its whole lifetime) also
 * counts against that budget.
 */
function gateDriver(client: PatchableClient) {
  if (client[PATCHED]) return;
  client[PATCHED] = true;

  const originalUnsafe = client.unsafe.bind(client);
  client.unsafe = ((...args: Parameters<typeof originalUnsafe>) => {
    const pending = originalUnsafe(...args) as unknown as PromiseLike<unknown> & {
      values?: (...valueArgs: unknown[]) => Promise<unknown>;
      execute?: (...execArgs: unknown[]) => Promise<unknown>;
      raw?: (...rawArgs: unknown[]) => Promise<unknown>;
      simple?: (...simpleArgs: unknown[]) => Promise<unknown>;
    };
    const settle = () => limitQuery(() => Promise.resolve(pending));

    return {
      // `db.select(...)` awaits `unsafe(...).values()`
      values: (...valueArgs: unknown[]) =>
        pending.values
          ? limitQuery(() => pending.values!(...valueArgs))
          : (settle() as Promise<unknown>),
      // `drizzle-orm` postgres-js driver calls `unsafe(...).execute()`
      execute: (...execArgs: unknown[]) =>
        pending.execute
          ? limitQuery(() => pending.execute!(...execArgs))
          : (settle() as Promise<unknown>),
      raw: (...rawArgs: unknown[]) =>
        pending.raw
          ? limitQuery(() => pending.raw!(...rawArgs))
          : (settle() as Promise<unknown>),
      simple: (...simpleArgs: unknown[]) =>
        pending.simple
          ? limitQuery(() => pending.simple!(...simpleArgs))
          : (settle() as Promise<unknown>),
      // `db.execute(...)` awaits the pending query directly
      then: (
        onFulfilled?: ((value: unknown) => unknown) | null,
        onRejected?: ((reason: unknown) => unknown) | null,
      ) => settle().then(onFulfilled as never, onRejected as never),
      catch: (onRejected: (reason: unknown) => unknown) => settle().catch(onRejected),
      finally: (onFinally: () => void) => settle().finally(onFinally),
    };
  }) as unknown as typeof client.unsafe;

  const originalBegin = client.begin.bind(client);
  client.begin = ((...args: Parameters<typeof originalBegin>) =>
    limitQuery(() => originalBegin(...args))) as typeof client.begin;
}

gateDriver(pgClient);

export const db = drizzle(pgClient, { schema });

export type Database = typeof db;

/** PostgreSQL/pooler error codes worth retrying; everything else is a real bug. */
const TRANSIENT_DB_CODES = new Set([
  "CONNECT_TIMEOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "53300",
  "57P01",
  "57P02",
  "57P03",
]);

/** Returns true when the error is a pooler/network hiccup rather than a query bug. */
export function isTransientDbError(error: unknown): boolean {
  let current: unknown = error;
  let depth = 0;
  while (current && depth < 5) {
    const candidate = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (typeof candidate.code === "string" && TRANSIENT_DB_CODES.has(candidate.code)) {
      return true;
    }
    if (
      typeof candidate.message === "string" &&
      /CONNECT_TIMEOUT|Connection terminated|connection closed|Connection refused|ECONNRESET|ETIMEDOUT|socket hang up/i.test(
        candidate.message,
      )
    ) {
      return true;
    }
    current = candidate.cause;
    depth += 1;
  }
  return false;
}

/**
 * Supavisor ignores the `statement_timeout` startup parameter (it resets every
 * client to its own default, which is minutes long), so a single stuck query or
 * a pooler connection that never answers can hold a serverless function until
 * Vercel kills it at 300s. Racing the promise guarantees the request fails in
 * seconds with a labelled error we can actually see in the logs.
 *
 * The underlying query is not cancelled (the driver has no cancel handle), so
 * the label is the important part: it tells us which query is the offender.
 */
export const DB_QUERY_TIMEOUT_MS = (() => {
  const configured = Number(process.env.DB_QUERY_TIMEOUT_MS);
  return Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : 15_000;
})();

export class DbQueryTimeoutError extends Error {
  readonly code = "DB_QUERY_TIMEOUT";
  readonly label: string;

  constructor(label: string, timeoutMs: number) {
    super(`Database operation "${label}" timed out after ${timeoutMs}ms`);
    this.name = "DbQueryTimeoutError";
    this.label = label;
  }
}

/** True when the failure is our own watchdog rather than a Postgres error. */
export function isDbQueryTimeoutError(error: unknown): error is DbQueryTimeoutError {
  return error instanceof DbQueryTimeoutError;
}

/**
 * Fails a database read after `timeoutMs` instead of waiting for the platform
 * timeout. Use it around page-level reads so one slow query cannot freeze a
 * whole route.
 */
export async function withQueryTimeout<T>(
  label: string,
  operation: Promise<T>,
  timeoutMs: number = DB_QUERY_TIMEOUT_MS,
): Promise<T> {
  // Detach a late rejection so a timed-out query can never surface as an
  // unhandled rejection inside the server runtime.
  operation.catch(() => undefined);

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          console.error(`[db] ${label} exceeded ${timeoutMs}ms`);
          reject(new DbQueryTimeoutError(label, timeoutMs));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Retries a database read when Supavisor/network drops the connection. Only
 * transient errors are retried; business and validation errors surface at once.
 * Each attempt is bounded by `withQueryTimeout` so a hung connection cannot
 * consume the whole request budget.
 */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  {
    attempts = 3,
    baseDelayMs = 150,
    label = "query",
    timeoutMs = DB_QUERY_TIMEOUT_MS,
  }: { attempts?: number; baseDelayMs?: number; label?: string; timeoutMs?: number } = {},
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await withQueryTimeout(label, operation(), timeoutMs);
    } catch (error) {
      lastError = error;
      if (!isTransientDbError(error) || attempt === attempts - 1) {
        throw error;
      }
      const delay = baseDelayMs * (attempt + 1) + Math.floor(Math.random() * 100);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

/**
 * Runs a database transaction with enforced statement/lock timeouts and optional
 * session context variables for defense-in-depth scoped queries.
 */
export async function withScopedTransaction<T>(
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
  context?: { userId?: string; teamId?: string; role?: string },
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL statement_timeout = '10s'`);
    await tx.execute(sql`SET LOCAL lock_timeout = '3s'`);
    if (context?.userId) {
      await tx.execute(sql`SELECT set_config('app.current_user_id', ${context.userId}, true)`);
    }
    if (context?.teamId) {
      await tx.execute(sql`SELECT set_config('app.current_team_id', ${context.teamId}, true)`);
    }
    if (context?.role) {
      await tx.execute(sql`SELECT set_config('app.current_role', ${context.role}, true)`);
    }
    return fn(tx);
  });
}
