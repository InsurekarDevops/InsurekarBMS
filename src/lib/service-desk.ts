/**
 * Shared Service Desk vocabulary and pure rules.
 *
 * Kept free of DB/React imports so it can be unit-tested and safely reused by
 * both server actions and client components.
 */

export const TICKET_DEPARTMENTS = [
  "operations",
  "accounts",
  "sales",
  "underwriting",
  "tech_support",
  "it",
  "general",
] as const;

export type TicketDepartment = (typeof TICKET_DEPARTMENTS)[number];

export const TICKET_PRIORITIES = ["low", "medium", "high", "urgent"] as const;

export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_STATUSES = [
  "new",
  "open",
  "in_progress",
  "waiting",
  "resolved",
  "closed",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_DEPARTMENT_LABELS: Record<TicketDepartment, string> = {
  operations: "Operations",
  accounts: "Accounts",
  sales: "Sales",
  underwriting: "Underwriting",
  tech_support: "Tech Support",
  it: "IT",
  general: "General",
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  new: "New",
  open: "Open",
  in_progress: "In Progress",
  waiting: "Waiting",
  resolved: "Resolved",
  closed: "Closed",
};

/** Ticket is considered finished once it reaches one of these states. */
export const TERMINAL_TICKET_STATUSES: ReadonlySet<string> = new Set(["resolved", "closed"]);

/**
 * First-response / resolution targets per priority. These are deliberately
 * centralised so the SLA clock is computed in exactly one place.
 */
export const SLA_HOURS_BY_PRIORITY: Record<TicketPriority, number> = {
  urgent: 4,
  high: 8,
  medium: 24,
  low: 72,
};

export function computeSlaDueAt(priority: TicketPriority, from: Date = new Date()): Date {
  const hours = SLA_HOURS_BY_PRIORITY[priority] ?? SLA_HOURS_BY_PRIORITY.medium;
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
  const pad = (value: number) => String(value).padStart(2, "0");
  const datePart = `${String(now.getUTCFullYear()).slice(-2)}${pad(
    now.getUTCMonth() + 1,
  )}${pad(now.getUTCDate())}`;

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
  role: "admin" | "management" | "team_lead" | "do";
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
  if (scope.ledTeamIds.length > 0) return scope.ledTeamIds;
  return scope.teamId ? [scope.teamId] : [];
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
