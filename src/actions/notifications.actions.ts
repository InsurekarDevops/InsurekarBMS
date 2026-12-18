"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { safeActionHandler } from "@/lib/safe-action";
import { requireSession } from "@/lib/rbac";
import { todayInKarachi } from "@/lib/notifications";
import {
  getNotificationsWithUnread,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/db/queries/notifications.queries";

const NotificationIdSchema = z.string().uuid("Validation: Invalid notification id");

/**
 * Every read filters by `session.profileId` on the server. The client only ever
 * sends a notification id, never a recipient id.
 */
export async function getMyNotificationsAction() {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const today = todayInKarachi();
    return getNotificationsWithUnread(session.profileId, today, 20);
  });
}

export async function markNotificationReadAction(id: string) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const notificationId = NotificationIdSchema.parse(id);
    const read = await markNotificationRead(session.profileId, notificationId);
    revalidatePath("/dashboard");
    return { read };
  });
}

export async function markAllNotificationsReadAction() {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const updated = await markAllNotificationsRead(session.profileId, todayInKarachi());
    revalidatePath("/dashboard");
    return { updated };
  });
}
