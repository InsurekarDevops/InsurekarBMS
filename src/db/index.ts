import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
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
 * Retries a database read when Supavisor/network drops the connection. Only
 * transient errors are retried; business and validation errors surface at once.
 */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  { attempts = 3, baseDelayMs = 150 }: { attempts?: number; baseDelayMs?: number } = {},
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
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
