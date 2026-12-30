"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  deals,
  permissionAuditLog,
  profiles,
  tasks,
  userRoles,
} from "@/db/schema";
import { safeActionHandler } from "@/lib/safe-action";
import { assertManagementOrAdmin, requireSession } from "@/lib/rbac";
import { todayInKarachi } from "@/lib/notifications";
import { pushNotifications } from "@/lib/services/notifications.service";
import {
  getNotificationsWithUnread,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationsRead,
  type ReadNotificationRow,
} from "@/db/queries/notifications.queries";

const NotificationIdSchema = z.string().uuid("Validation: Invalid notification id");

const RoleSchema = z.enum([
  "admin",
  "management",
  "team_lead",
  "do",
  "operation",
  "accounts",
]);

const SendNotificationSchema = z.object({
  audience: z.enum(["all", "roles", "users"]),
  roles: z.array(RoleSchema).max(10).optional(),
  userIds: z.array(NotificationIdSchema).max(2000).optional(),
  title: z.string().trim().min(1, "Validation: Title is required").max(200),
  message: z.string().trim().max(2000).optional().default(""),
  linkType: z.enum(["none", "deal", "client", "task"]).default("none"),
  linkId: NotificationIdSchema.nullable().optional(),
});

async function logNotificationReads(
  userId: string,
  rows: ReadNotificationRow[],
): Promise<void> {
  if (rows.length === 0) return;
  try {
    await db.insert(permissionAuditLog).values(
      rows.map((row) => ({
        targetUserId: userId,
        userAffected: userId,
        changedBy: userId,
        changeType: "notification_read",
        details: {
          notificationId: row.id,
          title: row.title,
          message: row.body,
          type: row.type,
          href: row.href,
          entityType: row.entityType,
          entityId: row.entityId,
        },
      })),
    );
  } catch (err) {
    // A failed audit row must never undo a successful read state.
    console.error("[notifications] activity log write failed:", err);
  }
}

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
    const row = await markNotificationRead(session.profileId, notificationId);
    if (row) await logNotificationReads(session.profileId, [row]);
    revalidatePath("/dashboard");
    revalidatePath("/activity");
    return { read: !!row };
  });
}

export async function markNotificationsReadAction(ids: string[]) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const notificationIds = z
      .array(NotificationIdSchema)
      .min(1, "Validation: No notifications selected")
      .max(100)
      .parse(ids);
    const rows = await markNotificationsRead(session.profileId, notificationIds);
    await logNotificationReads(session.profileId, rows);
    revalidatePath("/dashboard");
    revalidatePath("/activity");
    return { updated: rows.length };
  });
}

export async function markAllNotificationsReadAction() {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const rows = await markAllNotificationsRead(session.profileId, todayInKarachi());
    await logNotificationReads(session.profileId, rows);
    revalidatePath("/dashboard");
    revalidatePath("/activity");
    return { updated: rows.length };
  });
}

export async function sendManualNotificationAction(input: unknown) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = SendNotificationSchema.parse(input);

    let recipientIds: string[] = [];
    if (parsed.audience === "all") {
      const rows = await db.select({ id: profiles.id }).from(profiles);
      recipientIds = rows.map((row) => row.id);
    } else if (parsed.audience === "roles") {
      if (!parsed.roles || parsed.roles.length === 0) {
        throw new Error("Validation: Select at least one role");
      }
      const rows = await db
        .select({ userId: userRoles.userId })
        .from(userRoles)
        .where(inArray(userRoles.role, parsed.roles));
      recipientIds = rows.map((row) => row.userId);
    } else {
      if (!parsed.userIds || parsed.userIds.length === 0) {
        throw new Error("Validation: Select at least one user");
      }
      const rows = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(inArray(profiles.id, parsed.userIds));
      recipientIds = rows.map((row) => row.id);
    }

    recipientIds = [...new Set(recipientIds)];
    if (recipientIds.length === 0) {
      throw new Error("Validation: No recipients matched the selected audience");
    }

    let href: string | null = null;
    let linkId: string | null = null;
    if (parsed.linkType !== "none") {
      if (!parsed.linkId) {
        throw new Error("Validation: Select the linked record");
      }
      linkId = parsed.linkId;
      if (parsed.linkType === "deal") {
        const [row] = await db
          .select({ id: deals.id })
          .from(deals)
          .where(eq(deals.id, linkId))
          .limit(1);
        if (!row) throw new Error("Validation: Selected deal was not found");
        href = `/deals/${linkId}`;
      } else if (parsed.linkType === "client") {
        const [row] = await db
          .select({ id: clients.id })
          .from(clients)
          .where(and(eq(clients.id, linkId), isNull(clients.deletedAt)))
          .limit(1);
        if (!row) throw new Error("Validation: Selected client was not found");
        href = `/clients/${linkId}`;
      } else {
        const [row] = await db
          .select({ id: tasks.id })
          .from(tasks)
          .where(eq(tasks.id, linkId))
          .limit(1);
        if (!row) throw new Error("Validation: Selected task was not found");
        href = `/tasks`;
      }
    }

    const title = parsed.title;
    const message = parsed.message?.trim() || null;

    await pushNotifications(
      recipientIds.map((userId) => ({
        userId,
        type: "manual" as const,
        title,
        body: message,
        href,
        entityType: null,
        entityId: null,
        actorId: session.profileId,
      })),
    );

    await db.insert(permissionAuditLog).values({
      targetUserId: session.profileId,
      userAffected: session.profileId,
      changedBy: session.profileId,
      changeType: "notification_sent",
      details: {
        title,
        message,
        audience: parsed.audience,
        roles: parsed.roles ?? null,
        linkType: parsed.linkType,
        linkId,
        href,
        recipients: recipientIds.length,
      },
    });

    revalidatePath("/activity");
    revalidatePath("/dashboard");
    return { sent: recipientIds.length };
  });
}
