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
function extractPgError(err: unknown): {
  code?: string;
  detail?: string;
  tableName?: string;
  columnName?: string;
} {
  let cur: unknown = err;
  for (let i = 0; i < 5 && cur && typeof cur === "object"; i++) {
    const obj = cur as {
      code?: unknown;
      detail?: unknown;
      table_name?: unknown;
      table?: unknown;
      column_name?: unknown;
      column?: unknown;
      cause?: unknown;
    };
    if (typeof obj.code === "string") {
      return {
        code: obj.code,
        detail: typeof obj.detail === "string" ? obj.detail : undefined,
        tableName:
          typeof obj.table_name === "string"
            ? obj.table_name
            : typeof obj.table === "string"
              ? obj.table
              : undefined,
        columnName:
          typeof obj.column_name === "string"
            ? obj.column_name
            : typeof obj.column === "string"
              ? obj.column
              : undefined,
      };
    }
    cur = obj.cause;
  }
  return {};
}

export async function safeActionHandler<T>(action: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await action();
    return { data };
  } catch (err: unknown) {
    const errorId = crypto.randomUUID();
    console.error(`[Internal Error ${errorId}]:`, err);

    const zodErr = err as { name?: string; issues?: Array<{ message?: string; path?: unknown[] }> };
    if (zodErr?.name === "ZodError" && Array.isArray(zodErr.issues) && zodErr.issues.length > 0) {
      const first = zodErr.issues[0];
      return { error: first?.message || "Validation: Please check the submitted fields." };
    }

    const pgErr = extractPgError(err);

    if (pgErr.code === "23505") {
      return { error: "Duplicate record: an entry with this value already exists." };
    }
    if (pgErr.code === "42501") {
      return { error: "Forbidden: You do not have permission to perform this action." };
    }
    if (pgErr.code === "23503") {
      if (pgErr.detail?.includes("is still referenced from table")) {
        const refTable = pgErr.tableName ? pgErr.tableName.replace(/_/g, " ") : "other records";
        return {
          error: `Cannot delete: record is still linked to ${refTable}.`,
        };
      }
      return {
        error: "Referenced record (client, team, or user) no longer exists.",
      };
    }
    if (pgErr.code === "23502") {
      return {
        error: `Validation: Missing required field (${pgErr.columnName ?? "required value"}).`,
      };
    }
    if (pgErr.code === "23514") {
      return { error: "Validation: Value violates a database rule or constraint." };
    }
    if (pgErr.code === "22P02") {
      return { error: "Validation: Invalid ID or input format." };
    }
    if (pgErr.code === "42P01") {
      return { error: "Database schema update pending: a required table is missing." };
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
