/**
 * Pure decision helpers for renewal reminders.
 *
 * The SQL scope builder in `src/db/queries/renewal-reminders.queries.ts` decides
 * what a role may *see*; these functions decide what a role may *do* with a row
 * it already sees, and are shared by the server actions so a direct action call
 * can never bypass the page rules.
 *
 * Rules (confirmed with the client):
 * - DO: own reminders only, delete own pending only.
 * - Team Lead: sees own + reminders created by DOs in teams they lead, but can
 *   only modify/delete their own.
 * - Management/Admin: see and modify everything, delete anything.
 */

export type ReminderRole = "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";

export interface ReminderScopeLike {
  all: boolean;
  role: ReminderRole;
  profileId: string;
  ledTeamIds: string[];
}

export interface ReminderOwnershipLike {
  createdBy: string;
  teamId: string | null;
  status: string;
}

export function canViewReminder(
  scope: ReminderScopeLike,
  reminder: Pick<ReminderOwnershipLike, "createdBy" | "teamId">,
): boolean {
  if (scope.all) return true;
  if (reminder.createdBy === scope.profileId) return true;
  if (scope.role !== "team_lead") return false;
  return !!reminder.teamId && scope.ledTeamIds.includes(reminder.teamId);
}

/** Edit, reschedule, mark done and reopen all share the same rule. */
export function canModifyReminder(
  scope: ReminderScopeLike,
  reminder: Pick<ReminderOwnershipLike, "createdBy">,
): boolean {
  return scope.all || reminder.createdBy === scope.profileId;
}

export function canDeleteReminder(
  scope: ReminderScopeLike,
  reminder: ReminderOwnershipLike,
): boolean {
  if (scope.all) return true;
  return reminder.createdBy === scope.profileId && reminder.status === "pending";
}

export function canReopenReminder(
  scope: ReminderScopeLike,
  reminder: Pick<ReminderOwnershipLike, "createdBy">,
): boolean {
  return canModifyReminder(scope, reminder);
}

export type ReminderBucket = "overdue" | "today" | "upcoming" | "done";

export function bucketForReminder(
  status: string,
  reminderDate: string,
  today: string,
): ReminderBucket {
  if (status === "done") return "done";
  const day = reminderDate.slice(0, 10);
  if (day < today) return "overdue";
  if (day === today) return "today";
  return "upcoming";
}

export function reminderStatusLabel(
  status: string,
  reminderDate: string,
  today: string,
): "Done" | "Overdue" | "Due Today" | "Upcoming" {
  switch (bucketForReminder(status, reminderDate, today)) {
    case "done":
      return "Done";
    case "overdue":
      return "Overdue";
    case "today":
      return "Due Today";
    default:
      return "Upcoming";
  }
}
