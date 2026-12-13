import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { clients, profiles, renewalReminders, teams } from "@/db/schema";
import type { ServerVisibilityScope } from "@/lib/rbac";

/**
 * Visibility scope for renewal reminders.
 *
 * Ownership is creator-based and the team check uses the stored `team_id`
 * snapshot, never the creator's current team: moving a DO between teams must
 * not silently change who could already see historic reminders.
 */
export function buildRenewalReminderScopeWhere(scope: ServerVisibilityScope): SQL {
  const notDeleted = isNull(renewalReminders.deletedAt);

  if (scope.all) return notDeleted;

  if (scope.role === "team_lead") {
    if (scope.ledTeamIds.length === 0) {
      return and(notDeleted, eq(renewalReminders.createdBy, scope.profileId)) as SQL;
    }
    return and(
      notDeleted,
      or(
        eq(renewalReminders.createdBy, scope.profileId),
        inArray(renewalReminders.teamId, scope.ledTeamIds),
      ),
    ) as SQL;
  }

  return and(notDeleted, eq(renewalReminders.createdBy, scope.profileId)) as SQL;
}

export interface ReminderListFilters {
  search?: string;
  status?: "pending" | "done" | "all";
  creatorId?: string;
  from?: string;
  to?: string;
}

export interface ReminderListRow {
  id: string;
  clientId: string;
  clientName: string;
  clientDeleted: boolean;
  reminderDate: string;
  remarks: string | null;
  status: string;
  completedAt: string | null;
  createdBy: string;
  creatorName: string;
  creatorEmail: string;
  teamId: string | null;
  teamName: string | null;
  createdAt: string;
}

function serializeDate(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}

export async function listRenewalReminders(
  scope: ServerVisibilityScope,
  filters: ReminderListFilters = {},
  limit = 500,
): Promise<ReminderListRow[]> {
  const conditions: SQL[] = [buildRenewalReminderScopeWhere(scope)];

  if (filters.status && filters.status !== "all") {
    conditions.push(eq(renewalReminders.status, filters.status));
  }
  if (filters.creatorId) {
    conditions.push(eq(renewalReminders.createdBy, filters.creatorId));
  }
  if (filters.from) {
    conditions.push(gte(renewalReminders.reminderDate, filters.from));
  }
  if (filters.to) {
    conditions.push(lte(renewalReminders.reminderDate, filters.to));
  }
  const term = filters.search?.trim();
  if (term) {
    const pattern = `%${term}%`;
    conditions.push(
      or(
        ilike(clients.companyName, pattern),
        ilike(clients.fullName, pattern),
        ilike(renewalReminders.remarks, pattern),
        ilike(profiles.fullName, pattern),
        ilike(profiles.email, pattern),
      ) as SQL,
    );
  }

  const rows = await db
    .select({
      id: renewalReminders.id,
      clientId: renewalReminders.clientId,
      companyName: clients.companyName,
      clientFullName: clients.fullName,
      clientDeletedAt: clients.deletedAt,
      reminderDate: renewalReminders.reminderDate,
      remarks: renewalReminders.remarks,
      status: renewalReminders.status,
      completedAt: renewalReminders.completedAt,
      createdBy: renewalReminders.createdBy,
      creatorName: profiles.fullName,
      creatorEmail: profiles.email,
      teamId: renewalReminders.teamId,
      teamName: teams.name,
      createdAt: renewalReminders.createdAt,
    })
    .from(renewalReminders)
    .leftJoin(clients, eq(clients.id, renewalReminders.clientId))
    .leftJoin(profiles, eq(profiles.id, renewalReminders.createdBy))
    .leftJoin(teams, eq(teams.id, renewalReminders.teamId))
    .where(and(...conditions))
    .orderBy(asc(renewalReminders.reminderDate), desc(renewalReminders.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    clientId: row.clientId,
    clientName: row.companyName || row.clientFullName || "Deleted client",
    clientDeleted: !!row.clientDeletedAt,
    reminderDate: String(row.reminderDate).slice(0, 10),
    remarks: row.remarks ?? null,
    status: row.status,
    completedAt: row.completedAt ? serializeDate(row.completedAt) : null,
    createdBy: row.createdBy,
    creatorName: row.creatorName || row.creatorEmail || "Former user",
    creatorEmail: row.creatorEmail ?? "",
    teamId: row.teamId ?? null,
    teamName: row.teamName ?? null,
    createdAt: serializeDate(row.createdAt),
  }));
}

export interface ReminderCreatorOption {
  value: string;
  label: string;
}

/** Creators present in the caller's scoped reminders (TL/Management filter). */
export async function listReminderCreatorOptions(
  scope: ServerVisibilityScope,
): Promise<ReminderCreatorOption[]> {
  const rows = await db
    .selectDistinct({
      id: profiles.id,
      fullName: profiles.fullName,
      email: profiles.email,
    })
    .from(renewalReminders)
    .innerJoin(profiles, eq(profiles.id, renewalReminders.createdBy))
    .where(buildRenewalReminderScopeWhere(scope))
    .orderBy(asc(profiles.fullName));

  return rows.map((row) => ({
    value: row.id,
    label: row.fullName || row.email,
  }));
}

/** Client picker: every non-deleted client, per the confirmed decision. */
export async function listReminderClientOptions(): Promise<
  { value: string; label: string; sublabel?: string }[]
> {
  const rows = await db
    .select({
      id: clients.id,
      companyName: clients.companyName,
      fullName: clients.fullName,
      city: clients.city,
    })
    .from(clients)
    .where(isNull(clients.deletedAt))
    .orderBy(asc(clients.companyName), asc(clients.fullName))
    .limit(5000);

  return rows.map((row) => ({
    value: row.id,
    label: row.companyName || row.fullName || "Unnamed client",
    sublabel: row.companyName && row.fullName ? row.fullName : (row.city ?? undefined),
  }));
}

export async function getRenewalReminderForAction(id: string) {
  const [row] = await db
    .select({
      id: renewalReminders.id,
      clientId: renewalReminders.clientId,
      reminderDate: renewalReminders.reminderDate,
      remarks: renewalReminders.remarks,
      status: renewalReminders.status,
      createdBy: renewalReminders.createdBy,
      teamId: renewalReminders.teamId,
      deletedAt: renewalReminders.deletedAt,
    })
    .from(renewalReminders)
    .where(eq(renewalReminders.id, id));

  if (!row) return null;
  return { ...row, reminderDate: String(row.reminderDate).slice(0, 10) };
}
