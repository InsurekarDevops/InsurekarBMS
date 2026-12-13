import { sql } from "drizzle-orm";
import { date, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { profiles, teams } from "./auth";
import { clients } from "./clients";

/**
 * Manually created renewal reminders ("call this client on this date").
 * Ownership is creator-based; `team_id` is a snapshot of the creator's team at
 * creation time so a later team transfer does not retroactively change who can
 * see the reminder.
 */
export const renewalReminders = pgTable(
  "renewal_reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    reminderDate: date("reminder_date").notNull(),
    remarks: text("remarks"),
    status: text("status").notNull().default("pending"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedBy: uuid("completed_by"),
    createdBy: uuid("created_by").notNull(),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: uuid("deleted_by"),
    deleteReason: text("delete_reason"),
  },
  (table) => [
    index("idx_renewal_reminders_date").on(table.reminderDate),
    index("idx_renewal_reminders_created_by").on(table.createdBy),
    index("idx_renewal_reminders_team_id").on(table.teamId),
    index("idx_renewal_reminders_status_date").on(table.status, table.reminderDate),
    index("idx_renewal_reminders_client_id").on(table.clientId),
  ],
);

/**
 * Materialized, per-recipient notifications. Every read filters on `user_id`,
 * so recipient scoping is decided on the server at write time and never
 * trusted from the client.
 *
 * `notify_on` gates visibility: rows are written when the triggering event
 * happens, but the bell only shows them from that business date onward. For a
 * reminder dated next week this means the row exists immediately yet stays
 * hidden until the reminder date.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    actorId: uuid("actor_id"),
    notifyOn: date("notify_on").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_notifications_user_read").on(table.userId, table.readAt),
    index("idx_notifications_user_notify_on").on(table.userId, table.notifyOn),
    index("idx_notifications_entity").on(table.entityType, table.entityId),
    // One row per recipient/type/entity: cron backfills and action retries
    // upsert instead of duplicating bell items.
    uniqueIndex("uq_notifications_user_entity")
      .on(table.userId, table.type, table.entityType, table.entityId)
      .where(sql`entity_id IS NOT NULL`),
  ],
);
