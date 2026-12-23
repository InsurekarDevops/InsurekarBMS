import "server-only";
import {
  and,
  count as drizzleCount,
  desc,
  eq,
  inArray as drizzleInArray,
  isNull,
  lte,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import { notifications as notificationsTable } from "@/db/schema";
import type { NotificationItem } from "@/lib/notifications";

/**
 * Persisted notification queries.
 *
 * Rows are written once by `pushNotifications()` with a recipient already
 * resolved, so every read here is a plain `user_id` lookup. The bell renders
 * whatever is in this table — there is no derived feed and no polling.
 */

const notificationColumns = {
  id: notificationsTable.id,
  type: notificationsTable.type,
  title: notificationsTable.title,
  body: notificationsTable.body,
  href: notificationsTable.href,
  entityType: notificationsTable.entityType,
  entityId: notificationsTable.entityId,
  notifyOn: notificationsTable.notifyOn,
  readAt: notificationsTable.readAt,
  createdAt: notificationsTable.createdAt,
};

function serialize(row: {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  entityType: string | null;
  entityId: string | null;
  notifyOn: string;
  readAt: Date | null;
  createdAt: Date;
}): NotificationItem {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    href: row.href,
    entityType: row.entityType,
    entityId: row.entityId,
    notifyOn: typeof row.notifyOn === "string" ? row.notifyOn : String(row.notifyOn),
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listNotificationsForUser(
  userId: string,
  today: string,
  limit = 15,
): Promise<NotificationItem[]> {
  const rows = await db
    .select(notificationColumns)
    .from(notificationsTable)
    .where(and(eq(notificationsTable.userId, userId), lte(notificationsTable.notifyOn, today)))
    .orderBy(desc(notificationsTable.createdAt))
    .limit(limit);
  return rows.map(serialize);
}

/**
 * One query for the bell payload: visible rows plus the total unread count
 * computed with a window function before LIMIT, so callers do not need a
 * second COUNT query on every refresh.
 */
export async function getNotificationsWithUnread(
  userId: string,
  today: string,
  limit = 20,
): Promise<{ items: NotificationItem[]; unread: number }> {
  const rows = await db
    .select({
      ...notificationColumns,
      unreadTotal: sql<number>`(count(*) filter (where ${notificationsTable.readAt} is null) over ())::int`,
    })
    .from(notificationsTable)
    .where(and(eq(notificationsTable.userId, userId), lte(notificationsTable.notifyOn, today)))
    .orderBy(desc(notificationsTable.createdAt), desc(notificationsTable.id))
    .limit(limit);

  const unread = rows.length > 0 ? Number(rows[0].unreadTotal ?? 0) : 0;
  return {
    items: rows.map((row) => serialize(row)),
    unread,
  };
}

export async function countUnreadNotifications(userId: string, today: string): Promise<number> {
  const [row] = await db
    .select({ total: drizzleCount() })
    .from(notificationsTable)
    .where(
      and(
        eq(notificationsTable.userId, userId),
        isNull(notificationsTable.readAt),
        lte(notificationsTable.notifyOn, today),
      ),
    );
  return Number(row?.total ?? 0);
}

export interface ReadNotificationRow {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  entityType: string | null;
  entityId: string | null;
}

const readNotificationColumns = {
  id: notificationsTable.id,
  type: notificationsTable.type,
  title: notificationsTable.title,
  body: notificationsTable.body,
  href: notificationsTable.href,
  entityType: notificationsTable.entityType,
  entityId: notificationsTable.entityId,
};

/**
 * Marks one unread notification as read. Only the recipient can mark their own
 * row, and the `read_at IS NULL` guard means repeated clicks cannot duplicate
 * the activity-log entry.
 */
export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<ReadNotificationRow | null> {
  const updated = await db
    .update(notificationsTable)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notificationsTable.id, notificationId),
        eq(notificationsTable.userId, userId),
        isNull(notificationsTable.readAt),
      ),
    )
    .returning(readNotificationColumns);
  return updated[0] ?? null;
}

export async function markNotificationsRead(
  userId: string,
  notificationIds: string[],
): Promise<ReadNotificationRow[]> {
  if (notificationIds.length === 0) return [];
  return db
    .update(notificationsTable)
    .set({ readAt: new Date() })
    .where(
      and(
        drizzleInArray(notificationsTable.id, notificationIds),
        eq(notificationsTable.userId, userId),
        isNull(notificationsTable.readAt),
      ),
    )
    .returning(readNotificationColumns);
}

export async function markAllNotificationsRead(
  userId: string,
  today: string,
): Promise<ReadNotificationRow[]> {
  return db
    .update(notificationsTable)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notificationsTable.userId, userId),
        isNull(notificationsTable.readAt),
        lte(notificationsTable.notifyOn, today),
      ),
    )
    .returning(readNotificationColumns);
}

/** Used when a reminder is completed or reopened. */
export async function setEntityNotificationsRead(
  entityType: string,
  entityId: string,
  read: boolean,
): Promise<void> {
  await db
    .update(notificationsTable)
    .set({ readAt: read ? new Date() : null })
    .where(
      and(eq(notificationsTable.entityType, entityType), eq(notificationsTable.entityId, entityId)),
    );
}

export async function deleteEntityNotifications(
  entityType: string,
  entityIds: string | string[],
): Promise<void> {
  const ids = Array.isArray(entityIds) ? entityIds : [entityIds];
  if (ids.length === 0) return;
  await db
    .delete(notificationsTable)
    .where(
      and(
        eq(notificationsTable.entityType, entityType),
        drizzleInArray(notificationsTable.entityId, ids),
      ),
    );
}
