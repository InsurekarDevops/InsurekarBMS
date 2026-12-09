import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ticketSlaSettings } from "@/db/schema";
import { SLA_HOURS_BY_PRIORITY, type TicketPriority } from "@/lib/service-desk";

/**
 * Reads the editable SLA targets from `ticket_sla_settings`, falling back to
 * the shared defaults for any priority that has no row. Admin/Management can
 * change the values on /tickets/sla.
 */
export async function getSlaHoursMap(): Promise<Record<TicketPriority, number>> {
  const rows = await db.select().from(ticketSlaSettings);
  const map = { ...SLA_HOURS_BY_PRIORITY };
  for (const row of rows) {
    const priority = row.priority as TicketPriority;
    if (!(priority in map)) continue;
    const hours = Number(row.hours);
    if (Number.isFinite(hours) && hours > 0) map[priority] = hours;
  }
  return map;
}

export async function getSlaHoursForPriority(priority: TicketPriority): Promise<number> {
  try {
    const rows = await db
      .select({ hours: ticketSlaSettings.hours })
      .from(ticketSlaSettings)
      .where(eq(ticketSlaSettings.priority, priority))
      .limit(1);
    const hours = rows[0] ? Number(rows[0].hours) : Number.NaN;
    return Number.isFinite(hours) && hours > 0 ? hours : SLA_HOURS_BY_PRIORITY[priority];
  } catch {
    return SLA_HOURS_BY_PRIORITY[priority];
  }
}
