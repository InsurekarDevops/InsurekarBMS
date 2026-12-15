/**
 * Shared vocabulary and pure rules for the **employee query** SLA clock.
 *
 * Deliberately separate from `service-desk.ts` (ticket SLA): employee queries
 * use their own priorities, their own department list and their own targets
 * table (`query_sla_settings`). Mixing the two would let a ticket target leak
 * into query due dates. Kept free of DB/React imports so it can be unit-tested
 * and imported from client components.
 */

/** Mirrors the priorities accepted by `createQueryLogAction`. */
export const QUERY_PRIORITIES = ["urgent", "high", "medium", "low"] as const;

export type QueryPriority = (typeof QUERY_PRIORITIES)[number];

/** Mirrors the department enum accepted by `createQueryLogAction`. */
export const QUERY_DEPARTMENTS = [
  "operations",
  "accounts",
  "hrms",
  "sales",
  "it",
  "general",
] as const;

export type QueryDepartment = (typeof QUERY_DEPARTMENTS)[number];

/**
 * Fallback targets, in hours. Identical to the values that used to be hardcoded
 * in `hrms.actions.ts`, so a deploy with an empty settings table changes nothing.
 */
export const QUERY_SLA_HOURS_BY_PRIORITY: Record<QueryPriority, number> = {
  urgent: 4,
  high: 24,
  medium: 72,
  low: 120,
};

export const QUERY_PRIORITY_LABELS: Record<QueryPriority, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const QUERY_DEPARTMENT_LABELS: Record<QueryDepartment, string> = {
  operations: "Operations",
  accounts: "Accounts",
  hrms: "HRMS",
  sales: "Sales",
  it: "IT",
  general: "General",
};

export interface QuerySlaRow {
  /** `null` = the global default row. */
  department: string | null;
  priority: string;
  hours: number;
}

export interface QuerySlaIndex {
  /** Global defaults keyed by priority. */
  global: Partial<Record<QueryPriority, number>>;
  /** Per-department overrides keyed by department then priority. */
  departments: Record<string, Partial<Record<QueryPriority, number>>>;
}

function isQueryPriority(value: string): value is QueryPriority {
  return (QUERY_PRIORITIES as readonly string[]).includes(value);
}

function validHours(value: unknown): number | null {
  const hours = Number(value);
  return Number.isFinite(hours) && hours > 0 ? hours : null;
}

/** Turns raw `query_sla_settings` rows into a lookup, ignoring unusable rows. */
export function buildQuerySlaIndex(rows: QuerySlaRow[]): QuerySlaIndex {
  const index: QuerySlaIndex = { global: {}, departments: {} };

  for (const row of rows) {
    if (!isQueryPriority(row.priority)) continue;
    const hours = validHours(row.hours);
    if (hours === null) continue;

    if (!row.department) {
      index.global[row.priority] = hours;
      continue;
    }

    index.departments[row.department] = index.departments[row.department] ?? {};
    index.departments[row.department][row.priority] = hours;
  }

  return index;
}

/**
 * Effective target for one priority: department override → global row →
 * built-in default. Always returns a usable, positive number of hours.
 */
export function resolveQuerySlaHours(
  index: QuerySlaIndex,
  priority: string,
  department?: string | null,
): number {
  const key = isQueryPriority(priority) ? priority : "medium";

  if (department) {
    const override = index.departments[department]?.[key];
    if (override) return override;
  }

  return index.global[key] ?? QUERY_SLA_HOURS_BY_PRIORITY[key];
}

/** Full effective map for a department — used to prefill the settings card. */
export function resolveQuerySlaMap(
  index: QuerySlaIndex,
  department?: string | null,
): Record<QueryPriority, number> {
  return {
    urgent: resolveQuerySlaHours(index, "urgent", department),
    high: resolveQuerySlaHours(index, "high", department),
    medium: resolveQuerySlaHours(index, "medium", department),
    low: resolveQuerySlaHours(index, "low", department),
  };
}

/** `created + hours` as an ISO string — the single rule for every due date. */
export function computeQueryDueAt(hours: number, from: Date = new Date()): Date {
  return new Date(from.getTime() + hours * 60 * 60 * 1000);
}
