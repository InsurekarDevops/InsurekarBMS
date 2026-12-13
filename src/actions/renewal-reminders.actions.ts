"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clients, renewalReminders } from "@/db/schema";
import { safeActionHandler } from "@/lib/safe-action";
import { assertPermission, getServerVisibilityScope } from "@/lib/rbac";
import { todayInKarachi } from "@/lib/notifications";
import { canDeleteReminder, canModifyReminder, canViewReminder } from "@/lib/renewal-reminders";
import { getRenewalReminderForAction } from "@/db/queries/renewal-reminders.queries";
import {
  deleteEntityNotifications,
  setEntityNotificationsRead,
} from "@/db/queries/notifications.queries";
import { replaceRenewalReminderNotifications } from "@/lib/services/notifications.service";

const businessDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Choose a valid reminder date");

const ReminderFieldsSchema = z.object({
  clientId: z.string().uuid("Validation: Select a valid client"),
  reminderDate: businessDate,
  /** Optional by design: the reminder date is the only required field. */
  remarks: z.string().trim().max(1000, "Validation: Remarks are too long").optional().nullable(),
});

const CreateReminderSchema = ReminderFieldsSchema;
const UpdateReminderSchema = ReminderFieldsSchema.extend({
  id: z.string().uuid("Validation: Invalid reminder id"),
});
const ReminderIdSchema = z.string().uuid("Validation: Invalid reminder id");

async function assertClientExists(clientId: string): Promise<string> {
  const [client] = await db
    .select({
      id: clients.id,
      companyName: clients.companyName,
      fullName: clients.fullName,
    })
    .from(clients)
    .where(and(eq(clients.id, clientId), isNull(clients.deletedAt)));

  if (!client) throw new Error("Not Found: Client not found or was deleted.");
  return client.companyName || client.fullName || "Client";
}

/**
 * A bell write must never lose the reminder itself: if notification storage
 * fails we log and let the page refresh succeed. The future maintenance cron
 * backfills missing rows.
 */
async function safeSyncNotifications(input: {
  reminderId: string;
  clientName: string;
  reminderDate: string;
  remarks: string | null;
  createdBy: string;
  teamId: string | null;
}): Promise<void> {
  try {
    await replaceRenewalReminderNotifications(input);
  } catch (err) {
    console.error("[renewal-reminders] notification sync failed:", err);
  }
}

function revalidateReminderSurfaces(): void {
  revalidatePath("/renewals/reminders");
  revalidatePath("/renewals");
  revalidatePath("/dashboard");
}

export async function createRenewalReminderAction(input: z.infer<typeof CreateReminderSchema>) {
  return safeActionHandler(async () => {
    const session = await assertPermission("renewals.reminders", "add");
    const parsed = CreateReminderSchema.parse(input);
    const today = todayInKarachi();

    if (parsed.reminderDate < today) {
      throw new Error("Validation: Reminder date cannot be in the past.");
    }

    const clientName = await assertClientExists(parsed.clientId);
    const remarks = parsed.remarks?.trim() || null;

    const [created] = await db
      .insert(renewalReminders)
      .values({
        clientId: parsed.clientId,
        reminderDate: parsed.reminderDate,
        remarks,
        status: "pending",
        createdBy: session.profileId,
        teamId: session.teamId,
      })
      .returning({ id: renewalReminders.id, reminderDate: renewalReminders.reminderDate });

    await safeSyncNotifications({
      reminderId: created.id,
      clientName,
      reminderDate: String(created.reminderDate).slice(0, 10),
      remarks,
      createdBy: session.profileId,
      teamId: session.teamId,
    });

    revalidateReminderSurfaces();
    return { id: created.id };
  });
}

export async function updateRenewalReminderAction(input: z.infer<typeof UpdateReminderSchema>) {
  return safeActionHandler(async () => {
    await assertPermission("renewals.reminders", "edit");
    const parsed = UpdateReminderSchema.parse(input);
    const scope = await getServerVisibilityScope();

    const existing = await getRenewalReminderForAction(parsed.id);
    if (!existing || existing.deletedAt) throw new Error("Not Found: Reminder not found.");
    if (!canViewReminder(scope, existing) || !canModifyReminder(scope, existing)) {
      throw new Error("Forbidden: You cannot edit this reminder.");
    }

    const today = todayInKarachi();
    if (parsed.reminderDate < today && parsed.reminderDate !== existing.reminderDate) {
      throw new Error("Validation: Reminder date cannot be in the past.");
    }

    const clientName = await assertClientExists(parsed.clientId);
    const remarks = parsed.remarks?.trim() || null;

    const [updated] = await db
      .update(renewalReminders)
      .set({
        clientId: parsed.clientId,
        reminderDate: parsed.reminderDate,
        remarks,
        updatedAt: new Date(),
      })
      .where(and(eq(renewalReminders.id, parsed.id), isNull(renewalReminders.deletedAt)))
      .returning({ id: renewalReminders.id });

    if (!updated) throw new Error("Not Found: Reminder not found.");

    await safeSyncNotifications({
      reminderId: parsed.id,
      clientName,
      reminderDate: parsed.reminderDate,
      remarks,
      createdBy: existing.createdBy,
      teamId: existing.teamId,
    });

    revalidateReminderSurfaces();
    return { id: parsed.id };
  });
}

export async function completeRenewalReminderAction(id: string) {
  return safeActionHandler(async () => {
    const session = await assertPermission("renewals.reminders", "edit");
    const reminderId = ReminderIdSchema.parse(id);
    const scope = await getServerVisibilityScope();

    const existing = await getRenewalReminderForAction(reminderId);
    if (!existing || existing.deletedAt) throw new Error("Not Found: Reminder not found.");
    if (!canModifyReminder(scope, existing)) {
      throw new Error("Forbidden: You cannot complete this reminder.");
    }

    await db
      .update(renewalReminders)
      .set({
        status: "done",
        completedAt: new Date(),
        completedBy: session.profileId,
        updatedAt: new Date(),
      })
      .where(eq(renewalReminders.id, reminderId));

    try {
      await setEntityNotificationsRead("renewal_reminder", reminderId, true);
    } catch (err) {
      console.error("[renewal-reminders] notification read sync failed:", err);
    }

    revalidateReminderSurfaces();
    return { id: reminderId };
  });
}

export async function reopenRenewalReminderAction(id: string) {
  return safeActionHandler(async () => {
    await assertPermission("renewals.reminders", "edit");
    const reminderId = ReminderIdSchema.parse(id);
    const scope = await getServerVisibilityScope();

    const existing = await getRenewalReminderForAction(reminderId);
    if (!existing || existing.deletedAt) throw new Error("Not Found: Reminder not found.");
    if (!canModifyReminder(scope, existing)) {
      throw new Error("Forbidden: You cannot reopen this reminder.");
    }

    await db
      .update(renewalReminders)
      .set({ status: "pending", completedAt: null, completedBy: null, updatedAt: new Date() })
      .where(eq(renewalReminders.id, reminderId));

    const [client] = await db
      .select({ companyName: clients.companyName, fullName: clients.fullName })
      .from(clients)
      .where(eq(clients.id, existing.clientId));

    await safeSyncNotifications({
      reminderId,
      clientName: client?.companyName || client?.fullName || "Client",
      reminderDate: existing.reminderDate,
      remarks: existing.remarks,
      createdBy: existing.createdBy,
      teamId: existing.teamId,
    });

    revalidateReminderSurfaces();
    return { id: reminderId };
  });
}

export async function deleteRenewalReminderAction(id: string) {
  return safeActionHandler(async () => {
    const session = await assertPermission("renewals.reminders", "edit");
    const reminderId = ReminderIdSchema.parse(id);
    const scope = await getServerVisibilityScope();

    const existing = await getRenewalReminderForAction(reminderId);
    if (!existing || existing.deletedAt) throw new Error("Not Found: Reminder not found.");
    if (!canDeleteReminder(scope, existing)) {
      throw new Error("Forbidden: Only pending reminders you created can be deleted.");
    }

    await db
      .update(renewalReminders)
      .set({
        deletedAt: new Date(),
        deletedBy: session.profileId,
        deleteReason: "Deleted from Renewal Reminders",
        updatedAt: new Date(),
      })
      .where(eq(renewalReminders.id, reminderId));

    try {
      await deleteEntityNotifications("renewal_reminder", reminderId);
    } catch (err) {
      console.error("[renewal-reminders] notification cleanup failed:", err);
    }

    revalidateReminderSurfaces();
    return { id: reminderId };
  });
}
