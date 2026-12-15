import "server-only";
import { db } from "@/db";
import { querySlaSettings } from "@/db/schema";
import {
  buildQuerySlaIndex,
  QUERY_DEPARTMENTS,
  resolveQuerySlaHours,
  resolveQuerySlaMap,
  type QueryDepartment,
  type QuerySlaIndex,
} from "@/lib/query-sla";

/**
 * Reads the employee-query SLA targets. Any missing/invalid row falls back to
 * the built-in defaults, so a lookup never throws and never returns 0.
 */
export async function getQuerySlaIndex(): Promise<QuerySlaIndex> {
  try {
    const rows = await db
      .select({
        department: querySlaSettings.department,
        priority: querySlaSettings.priority,
        hours: querySlaSettings.hours,
      })
      .from(querySlaSettings);

    return buildQuerySlaIndex(
      rows.map((row) => ({
        department: row.department,
        priority: row.priority,
        hours: Number(row.hours),
      })),
    );
  } catch {
    return buildQuerySlaIndex([]);
  }
}

export async function getQuerySlaHoursFor(
  priority: string,
  department?: string | null,
): Promise<number> {
  return resolveQuerySlaHours(await getQuerySlaIndex(), priority, department);
}

/** Effective map per department (plus `null` for global) for the settings card. */
export async function getQuerySlaEffectiveMaps(): Promise<
  Array<{ department: QueryDepartment | null; hours: Record<string, number> }>
> {
  const index = await getQuerySlaIndex();
  const departments: Array<QueryDepartment | null> = [null, ...QUERY_DEPARTMENTS];
  return departments.map((department) => ({
    department,
    hours: resolveQuerySlaMap(index, department),
  }));
}
