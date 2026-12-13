import "server-only";
import { and, desc, eq, gte, inArray, isNull, lte, notInArray, or } from "drizzle-orm";
import { db } from "@/db";
import { dealStages, deals, invoices, tasks, tickets } from "@/db/schema";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import type { ServerVisibilityScope } from "@/lib/rbac";
import {
  sortNotifications,
  type AppNotification,
} from "@/lib/notifications";

/** Renewal look-ahead window, matching the Dashboard renewal reminders. */
const RENEWAL_HORIZON_DAYS = 45;
/** Per-source cap before the global cap — keeps the API payload small. */
const PER_SOURCE_LIMIT = 8;
const MAX_ITEMS = 25;

const CLOSED_TICKET_STATUSES = ["resolved", "closed"];
const DONE_TASK_STATUSES = ["done", "completed"];

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") {
    return value.length === 10 ? `${value}T00:00:00.000Z` : value;
  }
  return value.toISOString();
}

function daysBetween(today: string, date: string): number {
  return Math.round(
    (Date.parse(`${date}T00:00:00.000Z`) - Date.parse(`${today}T00:00:00.000Z`)) / 86_400_000,
  );
}

/**
 * Live notification feed for the signed-in user.
 *
 * Ordering, read state and rendering live on the client; this function only
 * assembles the current actionable items the user is allowed to see.
 */
export async function getNotificationFeed(
  scope: ServerVisibilityScope,
): Promise<AppNotification[]> {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const horizon = new Date(now.getTime() + RENEWAL_HORIZON_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const canApprove = scope.role === "admin" || scope.role === "management";

  const ticketScope =
    scope.all
      ? undefined
      : scope.role === "team_lead" && scope.ledTeamIds.length > 0
        ? or(
            inArray(tickets.assignedTeamId, scope.ledTeamIds),
            eq(tickets.assignedTo, scope.profileId),
            eq(tickets.createdBy, scope.profileId),
          )
        : or(eq(tickets.assignedTo, scope.profileId), eq(tickets.createdBy, scope.profileId));

  const [slaRows, taskRows, invoiceRows, renewalRows] = await Promise.all([
    db
      .select({
        id: tickets.id,
        ticketNumber: tickets.ticketNumber,
        subject: tickets.subject,
        priority: tickets.priority,
        slaDueAt: tickets.slaDueAt,
        updatedAt: tickets.updatedAt,
      })
      .from(tickets)
      .where(
        and(
          isNull(tickets.deletedAt),
          notInArray(tickets.status, CLOSED_TICKET_STATUSES),
          eq(tickets.slaBreached, true),
          ticketScope,
        ),
      )
      .orderBy(desc(tickets.slaDueAt))
      .limit(PER_SOURCE_LIMIT),

    db
      .select({
        id: tasks.id,
        title: tasks.title,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
        status: tasks.status,
      })
      .from(tasks)
      .where(
        and(
          eq(tasks.assignedTo, scope.profileId),
          notInArray(tasks.status, DONE_TASK_STATUSES),
          lte(tasks.dueDate, today),
        ),
      )
      .orderBy(tasks.dueDate)
      .limit(PER_SOURCE_LIMIT),

    canApprove
      ? db
          .select({
            id: invoices.id,
            invoiceNumber: invoices.invoiceNumber,
            totalAmount: invoices.totalAmount,
            createdAt: invoices.createdAt,
          })
          .from(invoices)
          .where(eq(invoices.status, "pending_approval"))
          .orderBy(desc(invoices.createdAt))
          .limit(PER_SOURCE_LIMIT)
      : Promise.resolve([]),

    db
      .select({
        id: deals.id,
        dealNumber: deals.dealNumber,
        renewalDate: deals.renewalDate,
        policyEndDate: deals.policyEndDate,
      })
      .from(deals)
      .leftJoin(dealStages, eq(deals.stageId, dealStages.id))
      .where(
        and(
          buildDealScopeWhere(scope),
          or(isNull(deals.stageId), eq(dealStages.isLost, false)),
          // Renewal date wins; fall back to policy end for older records.
          or(
            and(
              lte(deals.renewalDate, horizon),
              gte(deals.renewalDate, today),
            ),
            and(
              isNull(deals.renewalDate),
              lte(deals.policyEndDate, horizon),
              gte(deals.policyEndDate, today),
            ),
          ),
        ),
      )
      .orderBy(deals.renewalDate, deals.policyEndDate)
      .limit(PER_SOURCE_LIMIT),
  ]);

  const items: AppNotification[] = [];

  for (const ticket of slaRows) {
    items.push({
      id: `sla:${ticket.id}`,
      kind: "sla",
      priority: "urgent",
      title: `SLA breached — ${ticket.ticketNumber}`,
      description: ticket.subject,
      href: `/tickets/${ticket.id}`,
      occurredAt: iso(ticket.slaDueAt) ?? iso(ticket.updatedAt) ?? now.toISOString(),
    });
  }

  for (const task of taskRows) {
    if (!task.dueDate) continue;
    const overdue = daysBetween(today, task.dueDate) < 0;
    items.push({
      id: `task:${task.id}`,
      kind: "task",
      priority: overdue ? "urgent" : "high",
      title: overdue ? `Overdue task — ${task.title}` : `Due today — ${task.title}`,
      description: `Scheduled for ${task.dueDate}`,
      href: "/tasks",
      occurredAt: iso(task.dueDate) ?? now.toISOString(),
    });
  }

  for (const invoice of invoiceRows) {
    items.push({
      id: `approval:${invoice.id}`,
      kind: "approval",
      priority: "high",
      title: `Invoice ${invoice.invoiceNumber} awaits approval`,
      description: `Total PKR ${Number(invoice.totalAmount).toLocaleString("en-PK")}`,
      href: "/accounts/approvals",
      occurredAt: iso(invoice.createdAt) ?? now.toISOString(),
    });
  }

  for (const renewal of renewalRows) {
    const date = renewal.renewalDate ?? renewal.policyEndDate;
    if (!date) continue;
    const days = daysBetween(today, date);
    items.push({
      id: `renewal:${renewal.id}:${date}`,
      kind: "renewal",
      priority: days <= 7 ? "high" : "normal",
      title:
        days === 0
          ? `${renewal.dealNumber} renews today`
          : `${renewal.dealNumber} renews in ${days} day${days === 1 ? "" : "s"}`,
      description: `Policy period ends ${date}`,
      href: "/renewals",
      occurredAt: iso(date) ?? now.toISOString(),
    });
  }

  return sortNotifications(items).slice(0, MAX_ITEMS);
}


// --- Merged local notification table queries ---
import { count as drizzleCount, isNull as drizzleIsNull, lte as drizzleLte, desc as drizzleDesc, inArray as drizzleInArray } from "drizzle-orm";
import { notifications as notificationsTable } from "@/db/schema";
import type { NotificationItem } from "@/lib/notifications";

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
    .where(and(eq(notificationsTable.userId, userId), drizzleLte(notificationsTable.notifyOn, today)))
    .orderBy(drizzleDesc(notificationsTable.createdAt))
    .limit(limit);
  return rows.map(serialize);
}

export async function countUnreadNotifications(userId: string, today: string): Promise<number> {
  const [row] = await db
    .select({ total: drizzleCount() })
    .from(notificationsTable)
    .where(
      and(
        eq(notificationsTable.userId, userId),
        drizzleIsNull(notificationsTable.readAt),
        drizzleLte(notificationsTable.notifyOn, today),
      ),
    );
  return Number(row?.total ?? 0);
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<boolean> {
  const updated = await db
    .update(notificationsTable)
    .set({ readAt: new Date() })
    .where(and(eq(notificationsTable.id, notificationId), eq(notificationsTable.userId, userId)))
    .returning({ id: notificationsTable.id });
  return updated.length > 0;
}

export async function markAllNotificationsRead(userId: string, today: string): Promise<number> {
  const updated = await db
    .update(notificationsTable)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notificationsTable.userId, userId),
        drizzleIsNull(notificationsTable.readAt),
        drizzleLte(notificationsTable.notifyOn, today),
      ),
    )
    .returning({ id: notificationsTable.id });
  return updated.length;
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
    .where(and(eq(notificationsTable.entityType, entityType), eq(notificationsTable.entityId, entityId)));
}

export async function deleteEntityNotifications(
  entityType: string,
  entityIds: string | string[],
): Promise<void> {
  const ids = Array.isArray(entityIds) ? entityIds : [entityIds];
  if (ids.length === 0) return;
  await db
    .delete(notificationsTable)
    .where(and(eq(notificationsTable.entityType, entityType), drizzleInArray(notificationsTable.entityId, ids)));
}
