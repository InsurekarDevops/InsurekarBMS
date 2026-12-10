import "server-only";

/**
 * Small fixed-window rate limiter.
 *
 * Notes:
 * - State is per server instance. On serverless (Vercel) each warm lambda keeps
 *   its own bucket, so the effective limit is `limit x instances`. That still
 *   stops a single client from hammering a route, which is the point: without
 *   it, one signed-in user could loop uploads/previews and burn the function
 *   budget and the R2 egress allowance.
 * - Swap `hit()` for a Redis/Upstash implementation later without touching the
 *   call sites; they only need `{ ok, retryAfter }`.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_TRACKED_KEYS = 5000;

function sweep(now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  // Still full of live keys: drop the oldest half rather than grow forever.
  if (buckets.size >= MAX_TRACKED_KEYS) {
    const sorted = [...buckets.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
    for (const [key] of sorted.slice(0, Math.ceil(sorted.length / 2))) {
      buckets.delete(key);
    }
  }
}

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  /** Seconds until the window resets; 0 when allowed. */
  retryAfter: number;
}

export function hit(key: string, limit: number, windowMs: number): RateLimitResult {
  if (!Number.isFinite(limit) || limit <= 0) {
    return { ok: true, remaining: 0, retryAfter: 0 };
  }

  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_TRACKED_KEYS) sweep(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, retryAfter: 0 };
  }

  if (bucket.count >= limit) {
    return {
      ok: false,
      remaining: 0,
      retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  bucket.count += 1;
  return { ok: true, remaining: limit - bucket.count, retryAfter: 0 };
}

/** Best-effort client identifier for unauthenticated / pre-DB rate limiting. */
export function clientKey(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return req.headers.get("x-real-ip") ?? "unknown";
}

/** Test hook: clears all buckets. */
export function resetRateLimits() {
  buckets.clear();
}
