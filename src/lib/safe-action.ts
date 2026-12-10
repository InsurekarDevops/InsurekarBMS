import "server-only";

export type ActionResult<T> = {
  data?: T;
  error?: string;
};

/**
 * Wraps Server Actions to catch raw PostgreSQL / Drizzle exceptions,
 * log full diagnostics server-side with a correlation ref, and return
 * sanitized, user-friendly domain error messages.
 */
export async function safeActionHandler<T>(action: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await action();
    return { data };
  } catch (err: unknown) {
    const errorId = crypto.randomUUID();
    console.error(`[Internal Error ${errorId}]:`, err);

    const pgErr = err as { code?: string; message?: string };

    if (pgErr?.code === "23505") {
      return { error: "A record with this information already exists." };
    }
    if (pgErr?.code === "42501") {
      return { error: "You do not have permission to perform this action." };
    }
    if (pgErr?.code === "23503") {
      return {
        error: "The referenced item (e.g. client, team, or user) no longer exists.",
      };
    }

    // Domain errors are safe to show verbatim. Match case-insensitively so
    // `"Not Found: ..."` and `"Not found: ..."` both reach the user instead of
    // becoming an opaque "unexpected error, quote Ref ..." message.
    const DOMAIN_PREFIXES = [
      "unauthorized:",
      "forbidden:",
      "validation:",
      "not found:",
      "duplicate ",
      "transfer mismatch:",
      "custom installment",
    ];
    const message = err instanceof Error ? err.message : "";
    const lower = message.toLowerCase();
    const isDomainError = DOMAIN_PREFIXES.some((prefix) => lower.startsWith(prefix.toLowerCase()));
    if (isDomainError) {
      return { error: message };
    }

    return {
      error: `An unexpected error occurred. Please quote Ref: ${errorId.slice(0, 8)} to support.`,
    };
  }
}

/**
 * Enforces strict AbortSignal timeouts on downstream HTTP requests
 * (R2, webhooks, external APIs) to prevent server thread exhaustion.
 */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 8000,
): Promise<Response> {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    return await fetch(url, { ...options, signal });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new Error("Downstream service timed out. Please try again later.");
    }
    throw err;
  }
}
