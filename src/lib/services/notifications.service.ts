import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, notifications, teams, userRoles } from "@/db/schema";
import { NOTIFICATION_TYPE_META, todayInKarachi, type NotificationType } from "@/lib/notifications";

/**
 * Generic notification writer.
 *
 * Every feature that wants a bell item calls one of these helpers. Recipients
 * are always resolved on the server; the client never supplies a user id.
 */

type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface NotificationSeed {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string | null;
  href?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  actorId?: string | null;
  /** Business date the bell may first show this row. Defaults to today (PKT). */
  notifyOn?: string;
}

function truncate(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1)}…`;
}

const TYPE_TO_PREF_KEY: Partial<Record<NotificationType, string>> = {
  renewal_reminder: "emailRenewals",
  renewal_due: "emailRenewals",
  deal_assigned: "emailStageChanges",
  task_assigned: "emailTaskAssigned",
  ticket_assigned: "emailTicketUpdates",
  sla_delay: "emailTicketUpdates",
};

export async function pushNotifications(
  seeds: NotificationSeed[],
  executor: DbExecutor = db,
): Promise<number> {
  if (seeds.length === 0) return 0;

  // Respect per-user notification preferences stored in app_settings (`user_prefs:<profileId>`).
  // Users default to receiving all notifications unless they explicitly toggle a category off.
  const prefKeys = Array.from(
    new Set(
      seeds
        .filter((s) => Boolean(TYPE_TO_PREF_KEY[s.type]))
        .map((s) => `user_prefs:${s.userId}`),
    ),
  );

  const disabledByUser = new Map<string, Record<string, boolean>>();
  if (prefKeys.length > 0) {
    const rows = await executor
      .select({ key: appSettings.key, value: appSettings.value })
      .from(appSettings)
      .where(inArray(appSettings.key, prefKeys));
    for (const r of rows) {
      try {
        const parsed = JSON.parse(r.value) as Record<string, boolean>;
        if (parsed && typeof parsed === "object") {
          disabledByUser.set(r.key, parsed);
        }
      } catch {
        // Ignore malformed preference JSON and fall back to defaults (enabled).
      }
    }
  }

  const allowedSeeds = seeds.filter((seed) => {
    const prefKey = TYPE_TO_PREF_KEY[seed.type];
    if (!prefKey) return true;
    const prefs = disabledByUser.get(`user_prefs:${seed.userId}`);
    if (!prefs) return true;
    return prefs[prefKey] !== false;
  });

  if (allowedSeeds.length === 0) return 0;

  const today = todayInKarachi();
  await executor
    .insert(notifications)
    .values(
      allowedSeeds.map((seed) => ({
        userId: seed.userId,
        type: seed.type,
        title: seed.title,
        body: seed.body ?? null,
        href: seed.href ?? null,
        entityType: seed.entityType ?? null,
        entityId: seed.entityId ?? null,
        actorId: seed.actorId ?? null,
        notifyOn: seed.notifyOn ?? today,
      })),
    )
    // Backfills and retries must not duplicate an existing bell item.
    .onConflictDoNothing();
  return allowedSeeds.length;
}

/** Single-recipient convenience wrapper for cross-module event hooks. */
export async function notifyUser(
  seed: NotificationSeed,
  executor: DbExecutor = db,
): Promise<number> {
  return pushNotifications([seed], executor);
}

/**
 * Cross-module hooks (deals, tasks, tickets) must never fail the business
 * write because a bell row could not be stored. Failures are logged and the
 * maintenance cron can backfill later.
 */
export async function notifyUserSafe(seed: NotificationSeed): Promise<void> {
  try {
    await notifyUser(seed);
  } catch (err) {
    console.error("[notifications] write failed:", err);
  }
}

/**
 * Batch version of the recipient resolver, used by the daily cron so one run
 * does not issue two queries per reminder.
 */
export async function resolveCreatorAndLeadIdsBatch(
  items: { createdBy: string; teamId: string | null }[],
  executor: DbExecutor = db,
): Promise<string[][]> {
  if (items.length === 0) return [];

  const teamIds = [...new Set(items.map((item) => item.teamId).filter((v): v is string => !!v))];
  const leadRows =
    teamIds.length > 0
      ? await executor
          .select({ id: teams.id, leadId: teams.leadId })
          .from(teams)
          .where(inArray(teams.id, teamIds))
      : [];
  const leadByTeam = new Map(leadRows.map((row) => [row.id, row.leadId]));

  const leadIds = [...new Set(leadRows.map((row) => row.leadId).filter((v): v is string => !!v))];
  const roleRows =
    leadIds.length > 0
      ? await executor
          .select({ userId: userRoles.userId, role: userRoles.role })
          .from(userRoles)
          .where(inArray(userRoles.userId, leadIds))
      : [];
  const roleByUser = new Map(roleRows.map((row) => [row.userId, row.role]));

  return items.map((item) => {
    const recipients = new Set<string>([item.createdBy]);
    const leadId = item.teamId ? leadByTeam.get(item.teamId) : null;
    if (leadId && leadId !== item.createdBy && roleByUser.get(leadId) === "team_lead") {
      recipients.add(leadId);
    }
    return [...recipients];
  });
}

/**
 * Reminder recipients (confirmed rules):
 * - the creator always;
 * - the lead of the creator's team at creation time, when that lead is a
 *   plain Team Lead. Management/Admin are list-only, so they never receive a
 *   bell row for a reminder they did not create.
 */
export async function resolveReminderRecipientIds(
  creatorId: string,
  teamId: string | null,
  executor: DbExecutor = db,
): Promise<string[]> {
  const [recipients] = await resolveCreatorAndLeadIdsBatch(
    [{ createdBy: creatorId, teamId }],
    executor,
  );
  return recipients ?? [creatorId];
}

export interface RenewalReminderNotificationInput {
  reminderId: string;
  clientName: string;
  reminderDate: string;
  remarks?: string | null;
  createdBy: string;
  teamId: string | null;
  executor?: DbExecutor;
}

/**
 * Writes (or rewrites) the bell rows for one reminder.
 *
 * Replace-instead-of-upsert keeps re reschedules correct: the recipient set is
 * recomputed, `notify_on` follows the new date and any previous read state is
 * cleared so the reminder reappears on its new day.
 */
export async function replaceRenewalReminderNotifications(
  input: RenewalReminderNotificationInput,
): Promise<string[]> {
  const executor = input.executor ?? db;
  const recipients = await resolveReminderRecipientIds(input.createdBy, input.teamId, executor);

  await executor
    .delete(notifications)
    .where(
      and(
        eq(notifications.entityType, "renewal_reminder"),
        eq(notifications.entityId, input.reminderId),
      ),
    );

  const remarks = input.remarks?.trim() ?? "";
  const body = remarks ? `${input.clientName} · ${truncate(remarks, 160)}` : input.clientName;

  await pushNotifications(
    recipients.map((userId) => ({
      userId,
      type: "renewal_reminder" as const,
      title: "Renewal reminder",
      body,
      href: `${NOTIFICATION_TYPE_META.renewal_reminder.href}?reminder=${input.reminderId}`,
      entityType: "renewal_reminder",
      entityId: input.reminderId,
      actorId: input.createdBy,
      notifyOn: input.reminderDate,
    })),
    executor,
  );

  return recipients;
}
