/**
 * Shared Service Desk vocabulary and pure rules.
 *
 * Kept free of DB/React imports so it can be unit-tested and safely reused by
 * both server actions and client components.
 */

import { todayInKarachi } from "@/lib/notifications";

/** Mirrors the PostgreSQL `ticket_department` enum. */
export const TICKET_DEPARTMENTS = ["operations", "accounts", "technology", "sales"] as const;

export type TicketDepartment = (typeof TICKET_DEPARTMENTS)[number];

/** Mirrors the PostgreSQL `ticket_priority` enum. */
export const TICKET_PRIORITIES = ["critical", "high", "medium", "low"] as const;

export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

/** Mirrors the PostgreSQL `ticket_status` enum. */
export const TICKET_STATUSES = [
  "new",
  "assigned",
  "in_progress",
  "on_hold",
  "resolved",
  "closed",
  "reopened",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

/**
 * Ticket categories. The `tickets.category` column is free text, so this is
 * only the suggested vocabulary shown on the create form; existing rows with
 * any other value still render as-is.
 */
export const TICKET_CATEGORIES = [
  "Policy Issuance",
  "Endorsement",
  "Claims",
  "Billing",
  "Documentation",
  "Technical",
  "Other",
] as const;

export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_DEPARTMENT_LABELS: Record<TicketDepartment, string> = {
  operations: "Operations",
  accounts: "Accounts",
  technology: "Technology",
  sales: "Sales",
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  new: "New",
  assigned: "Assigned",
  in_progress: "In Progress",
  on_hold: "On Hold",
  resolved: "Resolved",
  closed: "Closed",
  reopened: "Reopened",
};

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

/** Ticket is considered finished once it reaches one of these states. */
export const TERMINAL_TICKET_STATUSES: ReadonlySet<string> = new Set(["resolved", "closed"]);

/**
 * Fallback first-response / resolution targets per priority. The live values
 * come from `ticket_sla_settings` (editable on /tickets/sla); these defaults
 * only apply when a row is missing.
 */
export const SLA_HOURS_BY_PRIORITY: Record<TicketPriority, number> = {
  critical: 2,
  high: 4,
  medium: 8,
  low: 24,
};

export function computeSlaDueAt(
  priority: TicketPriority,
  from: Date = new Date(),
  hoursByPriority: Partial<Record<TicketPriority, number>> = {},
): Date {
  const hours =
    hoursByPriority[priority] ?? SLA_HOURS_BY_PRIORITY[priority] ?? SLA_HOURS_BY_PRIORITY.medium;
  return new Date(from.getTime() + hours * 60 * 60 * 1000);
}

export function isSlaBreached(
  ticket: { slaDueAt?: Date | string | null; status: string },
  now: Date = new Date(),
): boolean {
  if (!ticket.slaDueAt) return false;
  if (TERMINAL_TICKET_STATUSES.has(ticket.status)) return false;

  const due = ticket.slaDueAt instanceof Date ? ticket.slaDueAt : new Date(ticket.slaDueAt);

  if (Number.isNaN(due.getTime())) return false;
  return due.getTime() < now.getTime();
}

const TICKET_NUMBER_RANDOM_SPACE = 36 ** 4;

/**
 * Generates a human-readable ticket number with a random suffix so numbers
 * never depend on millisecond timing (the previous `Date.now()` slice could
 * collide). Format: TKT-YYMMDD-XXXX.
 */
export function buildTicketNumber(
  now: Date = new Date(),
  random: () => number = Math.random,
): string {
  // Business day in Pakistan, not the server's UTC day: a ticket opened at
  // 02:00 PKT must not be stamped with yesterday's date.
  const [year, month, day] = todayInKarachi(now).split("-");
  const datePart = `${year.slice(-2)}${month}${day}`;

  const roll = Math.min(
    Math.max(Math.floor(random() * TICKET_NUMBER_RANDOM_SPACE), 0),
    TICKET_NUMBER_RANDOM_SPACE - 1,
  );
  const randomPart = roll.toString(36).toUpperCase().padStart(4, "0");

  return `TKT-${datePart}-${randomPart}`;
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && (error as { code?: string }).code === "23505"
  );
}

export interface TicketAccessScope {
  all: boolean;
  role: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
  profileId: string;
  teamId: string | null;
  ledTeamIds: string[];
}

export interface TicketAccessRow {
  createdBy: string;
  assignedTo: string | null;
  assignedTeamId: string | null;
}

function teamIdsInScope(scope: TicketAccessScope): string[] {
  return scope.ledTeamIds;
}

function isOwnOrAssigned(scope: TicketAccessScope, ticket: TicketAccessRow): boolean {
  return ticket.createdBy === scope.profileId || ticket.assignedTo === scope.profileId;
}

function isInScopedTeam(scope: TicketAccessScope, ticket: TicketAccessRow): boolean {
  if (!ticket.assignedTeamId) return false;
  return teamIdsInScope(scope).includes(ticket.assignedTeamId);
}

/** Admin/management see everything; team leads see their teams; DOs see own/assigned. */
export function canViewTicket(scope: TicketAccessScope, ticket: TicketAccessRow): boolean {
  if (scope.all) return true;
  if (scope.role === "team_lead") {
    return isOwnOrAssigned(scope, ticket) || isInScopedTeam(scope, ticket);
  }
  return isOwnOrAssigned(scope, ticket);
}

/** Status updates follow the same visibility rules as reading a ticket. */
export function canUpdateTicketStatus(scope: TicketAccessScope, ticket: TicketAccessRow): boolean {
  return canViewTicket(scope, ticket);
}

/**
 * Soft-delete is stricter: admins/managers may delete anything, team leads may
 * delete their team's tickets, DOs only tickets they created.
 */
export function canDeleteTicket(scope: TicketAccessScope, ticket: TicketAccessRow): boolean {
  if (scope.all) return true;
  if (scope.role === "team_lead") {
    return ticket.createdBy === scope.profileId || isInScopedTeam(scope, ticket);
  }
  return ticket.createdBy === scope.profileId;
}
