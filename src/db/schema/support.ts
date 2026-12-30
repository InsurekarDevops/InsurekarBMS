import {
  pgTable,
  uuid,
  text,
  boolean,
  date,
  timestamp,
  jsonb,
  numeric,
  integer,
} from "drizzle-orm/pg-core";
import { profiles, teams } from "./auth";
import { clients } from "./clients";
import { deals } from "./deals";

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description"),
  startDate: date("start_date"),
  dueDate: date("due_date"),
  priority: text("priority").notNull().default("medium"),
  status: text("status").notNull().default("open"),
  dealId: uuid("deal_id").references(() => deals.id),
  clientId: uuid("client_id").references(() => clients.id),
  assignedTo: uuid("assigned_to").references(() => profiles.id),
  createdBy: uuid("created_by").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const tickets = pgTable("tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  ticketNumber: text("ticket_number").notNull(),
  title: text("title"),
  subject: text("subject").notNull(),
  description: text("description"),
  category: text("category"),
  department: text("department").notNull().default("operations"),
  priority: text("priority").notNull().default("medium"),
  status: text("status").notNull().default("new"),
  assignedTo: uuid("assigned_to").references(() => profiles.id),
  assignedTeamId: uuid("assigned_team_id").references(() => teams.id),
  dueDate: date("due_date"),
  slaDueAt: timestamp("sla_due_at", { withTimezone: true }),
  slaBreached: boolean("sla_breached").notNull().default(false),
  firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolutionMinutes: integer("resolution_minutes"),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  clientId: uuid("client_id").references(() => clients.id),
  dealId: uuid("deal_id").references(() => deals.id),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: uuid("deleted_by").references(() => profiles.id),
  deleteReason: text("delete_reason"),
});

export const ticketSlaSettings = pgTable("ticket_sla_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  priority: text("priority").notNull().unique(),
  categoryId: uuid("category_id"),
  hours: numeric("hours", { precision: 6, scale: 2 }).notNull().default("8"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Conversation thread + attachment storage for tickets.
 * Declared here so the app no longer relies on raw SQL for ticket messages.
 */
export const ticketMessages = pgTable("ticket_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  ticketId: uuid("ticket_id")
    .notNull()
    .references(() => tickets.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  attachmentUrl: text("attachment_url"),
  createdBy: uuid("created_by").references(() => profiles.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: uuid("deleted_by").references(() => profiles.id, {
    onDelete: "set null",
  }),
  deleteReason: text("delete_reason"),
});

export const userPermissions = pgTable("user_permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  permKey: text("perm_key").notNull(),
  level: text("level").notNull().default("none"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const permissionAuditLog = pgTable("permission_audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  targetUserId: uuid("target_user_id").notNull(),
  userAffected: uuid("user_affected").notNull(),
  changedBy: uuid("changed_by"),
  changeType: text("change_type").notNull(),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
