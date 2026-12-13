import { NextResponse } from "next/server";
import { and, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { clients, notifications, renewalReminders } from "@/db/schema";
import { todayInKarachi } from "@/lib/notifications";
import {
  pushNotifications,
  resolveCreatorAndLeadIdsBatch,
  type NotificationSeed,
} from "@/lib/services/notifications.service";

export const dynamic = "force-dynamic";

const PRUNE_READ_AFTER_DAYS = 90;
const MAX_REMINDERS_PER_RUN = 500;

/**
 * Daily notification maintenance.
 *
 * 1. Backfill bell rows missing for pending reminders (covers team changes and
 *    writes that failed without blocking the reminder itself).
 * 2. Re-align `notify_on` after a reschedule, preserving read state.
 * 3. Drop bell rows for completed / deleted reminders.
 * 4. Prune read rows older than 90 days.
 *
 * Idempotent: the partial unique index plus `onConflictDoNothing` means repeat
 * runs never duplicate an item.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const today = todayInKarachi();

    const pending = await db
      .select({
        id: renewalReminders.id,
        reminderDate: renewalReminders.reminderDate,
        remarks: renewalReminders.remarks,
        createdBy: renewalReminders.createdBy,
        teamId: renewalReminders.teamId,
        clientCompany: clients.companyName,
        clientName: clients.fullName,
      })
      .from(renewalReminders)
      .leftJoin(clients, eq(clients.id, renewalReminders.clientId))
      .where(and(eq(renewalReminders.status, "pending"), isNull(renewalReminders.deletedAt)))
      .limit(MAX_REMINDERS_PER_RUN);

    const pendingIds = pending.map((row) => row.id);

    const existingRows =
      pendingIds.length > 0
        ? await db
            .select({
              entityId: notifications.entityId,
              userId: notifications.userId,
              notifyOn: notifications.notifyOn,
            })
            .from(notifications)
            .where(
              and(
                eq(notifications.entityType, "renewal_reminder"),
                inArray(notifications.entityId, pendingIds),
              ),
            )
        : [];

    const existingByEntity = new Map<
      string,
      { recipients: Set<string>; notifyOn: string | null }
    >();
    for (const row of existingRows) {
      if (!row.entityId) continue;
      const entry = existingByEntity.get(row.entityId) ?? {
        recipients: new Set<string>(),
        notifyOn: String(row.notifyOn).slice(0, 10),
      };
      entry.recipients.add(row.userId);
      existingByEntity.set(row.entityId, entry);
    }

    const recipientSets = await resolveCreatorAndLeadIdsBatch(
      pending.map((reminder) => ({ createdBy: reminder.createdBy, teamId: reminder.teamId })),
    );

    const seeds: NotificationSeed[] = [];
    let alignedNotifyOn = 0;

    for (const [index, reminder] of pending.entries()) {
      const reminderDate = String(reminder.reminderDate).slice(0, 10);
      const existing = existingByEntity.get(reminder.id);
      const expectedRecipients = recipientSets[index] ?? [reminder.createdBy];

      if (!existing) {
        const clientLabel = reminder.clientCompany || reminder.clientName || "Client";
        const remarks = reminder.remarks?.trim() ?? "";
        const body = remarks
          ? `${clientLabel} · ${remarks.length > 160 ? `${remarks.slice(0, 159)}…` : remarks}`
          : clientLabel;

        for (const userId of expectedRecipients) {
          seeds.push({
            userId,
            type: "renewal_reminder",
            title: "Renewal reminder",
            body,
            href: `/renewals/reminders?reminder=${reminder.id}`,
            entityType: "renewal_reminder",
            entityId: reminder.id,
            actorId: reminder.createdBy,
            notifyOn: reminderDate,
          });
        }
        continue;
      }

      const missing = expectedRecipients.filter((id) => !existing.recipients.has(id));
      if (missing.length > 0) {
        const clientLabel = reminder.clientCompany || reminder.clientName || "Client";
        for (const userId of missing) {
          seeds.push({
            userId,
            type: "renewal_reminder",
            title: "Renewal reminder",
            body: clientLabel,
            href: `/renewals/reminders?reminder=${reminder.id}`,
            entityType: "renewal_reminder",
            entityId: reminder.id,
            actorId: reminder.createdBy,
            notifyOn: reminderDate,
          });
        }
      }

      if (existing.notifyOn !== reminderDate) {
        await db
          .update(notifications)
          .set({ notifyOn: reminderDate })
          .where(
            and(
              eq(notifications.entityType, "renewal_reminder"),
              eq(notifications.entityId, reminder.id),
            ),
          );
        alignedNotifyOn += 1;
      }
    }

    const backfilled = await pushNotifications(seeds);

    // Completed or soft-deleted reminders must leave the bell entirely.
    const closedReminderIds = db
      .select({ id: renewalReminders.id })
      .from(renewalReminders)
      .where(or(eq(renewalReminders.status, "done"), isNotNull(renewalReminders.deletedAt)));

    const removedForClosed = await db
      .delete(notifications)
      .where(
        and(
          eq(notifications.entityType, "renewal_reminder"),
          inArray(notifications.entityId, closedReminderIds),
        ),
      )
      .returning({ id: notifications.id });

    const pruneCutoff = new Date(Date.now() - PRUNE_READ_AFTER_DAYS * 24 * 60 * 60 * 1000);
    const pruned = await db
      .delete(notifications)
      .where(and(isNotNull(notifications.readAt), lt(notifications.readAt, pruneCutoff)))
      .returning({ id: notifications.id });

    return NextResponse.json({
      ranAt: new Date().toISOString(),
      today,
      pendingReminders: pending.length,
      backfilled,
      alignedNotifyOn,
      removedForClosed: removedForClosed.length,
      pruned: pruned.length,
    });
  } catch (error) {
    console.error("[cron/daily-notifications] failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }
}
