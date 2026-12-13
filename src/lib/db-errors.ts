/**
 * Narrow helpers for telling "the database is missing an object" apart from a
 * real query bug.
 *
 * A missing migration is an operator/deployment problem, not a code defect, so
 * pages may render an explanatory notice for it. Anything else must keep
 * throwing — silently swallowing query errors hides genuine bugs.
 */

interface PgErrorLike {
  code?: unknown;
  message?: unknown;
  cause?: unknown;
}

/** PostgreSQL `undefined_table`. */
export const PG_UNDEFINED_TABLE = "42P01";

function isMissingRelationError(error: unknown, depth = 0): boolean {
  if (!error || depth > 4) return false;
  const candidate = error as PgErrorLike;

  if (candidate.code === PG_UNDEFINED_TABLE) return true;
  if (
    typeof candidate.message === "string" &&
    /relation "[\w.]+" does not exist/i.test(candidate.message)
  ) {
    return true;
  }

  return isMissingRelationError(candidate.cause, depth + 1);
}

/**
 * True when the failure means a table or view referenced by the query has not
 * been created yet (pending migration).
 */
export function isMissingRelation(error: unknown): boolean {
  return isMissingRelationError(error);
}
