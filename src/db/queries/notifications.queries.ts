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
