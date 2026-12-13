/**
 * Notification feed helpers.
 *
 * The feed is derived live from operational tables (SLA breaches, due tasks,
 * pending invoice approvals and upcoming renewals) instead of being copied into
 * a `notifications` table. Nothing can go stale, there is no reminder RPC or
 * cron to keep alive, and every item always links to the current record.
 */

export type NotificationKind = "sla" | "task" | "approval" | "renewal";
export type NotificationPriority = "urgent" | "high" | "normal";

export interface AppNotification {
  /** Stable across reloads; also the read-state key. */
  id: string;
  kind: NotificationKind;
  priority: NotificationPriority;
  title: string;
  description: string | null;
  href: string;
  /** ISO timestamp used for ordering and the relative-time label. */
  occurredAt: string;
}

export const NOTIFICATION_PRIORITY_RANK: Record<NotificationPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
};

export const NOTIFICATION_KIND_LABEL: Record<NotificationKind, string> = {
  sla: "SLA",
  task: "Task",
  approval: "Approval",
  renewal: "Renewal",
};

/** Urgent first, then newest within the same priority. */
export function sortNotifications(items: readonly AppNotification[]): AppNotification[] {
  return [...items].sort((a, b) => {
    const byPriority = NOTIFICATION_PRIORITY_RANK[a.priority] - NOTIFICATION_PRIORITY_RANK[b.priority];
    if (byPriority !== 0) return byPriority;
    return Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
  });
}

export function unreadNotifications(
  items: readonly AppNotification[],
  readIds: ReadonlySet<string>,
): AppNotification[] {
  return items.filter((item) => !readIds.has(item.id));
}

export interface NotificationSummary {
  total: number;
  unread: number;
  byKind: Record<NotificationKind, number>;
}

export function summarizeNotifications(
  items: readonly AppNotification[],
  readIds: ReadonlySet<string>,
): NotificationSummary {
  const byKind: Record<NotificationKind, number> = { sla: 0, task: 0, approval: 0, renewal: 0 };
  let unread = 0;
  for (const item of items) {
    if (readIds.has(item.id)) continue;
    unread += 1;
    byKind[item.kind] += 1;
  }
  return {
    total: items.length,
    unread,
    byKind,
  };
}

/** `localStorage` key for the persisted read/dismissed ids of one user. */
export function readStateKey(profileId: string): string {
  return `ib-notif-read:${profileId}`;
}

/** Compact relative time for menu rows: "just now", "12m ago", "3h ago", "2d ago". */
export function formatRelativeTime(iso: string, now: number = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const diff = Math.max(0, now - then);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}


// --- Merged local renewal-reminders notification catalog ---
/**
 * Client-safe notification catalog.
 *
 * The bell is deliberately generic: every notification row carries a `type`
 * from this catalog, so renewal reminders, deal assignments, task assignments,
 * invoice approvals, SLA escalations and future system messages all render in
 * the same dropdown. Adding a new notification source means adding one entry
 * here plus a `pushNotifications()` call on the server — no bell changes.
 */

export const NOTIFICATION_TYPE_META = {
  renewal_reminder: {
    label: "Renewal reminder",
    group: "Renewals",
    href: "/renewals/reminders",
  },
  renewal_due: {
    label: "Policy renewal due",
    group: "Renewals",
    href: "/renewals",
  },
  deal_assigned: {
    label: "Deal assigned",
    group: "Deals",
    href: "/deals",
  },
  task_assigned: {
    label: "Task assigned",
    group: "Tasks",
    href: "/tasks",
  },
  ticket_assigned: {
    label: "Ticket assigned",
    group: "Service Desk",
    href: "/tickets",
  },
  invoice_approval: {
    label: "Invoice awaiting approval",
    group: "Accounts",
    href: "/accounts/approvals",
  },
  sla_delay: {
    label: "SLA delay",
    group: "Service Desk",
    href: "/tickets/sla",
  },
  system: {
    label: "System",
    group: "System",
    href: "/dashboard",
  },
} as const;

export type NotificationType = keyof typeof NOTIFICATION_TYPE_META;

export const NOTIFICATION_TYPES = Object.keys(NOTIFICATION_TYPE_META) as NotificationType[];

export function isNotificationType(value: string): value is NotificationType {
  return Object.prototype.hasOwnProperty.call(NOTIFICATION_TYPE_META, value);
}

export function notificationTypeLabel(type: string): string {
  return isNotificationType(type) ? NOTIFICATION_TYPE_META[type].label : "Notification";
}

export function notificationTypeHref(type: string): string {
  return isNotificationType(type) ? NOTIFICATION_TYPE_META[type].href : "/dashboard";
}

/** Shape passed from server pages/actions into the bell. */
export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  entityType: string | null;
  entityId: string | null;
  notifyOn: string;
  readAt: string | null;
  createdAt: string;
}

/**
 * Today as a `YYYY-MM-DD` string in the company timezone.
 *
 * The database stores plain `date` columns, so "is this notification due?"
 * must be decided by the business day, not by the server's UTC clock. Every
 * caller passes this value into SQL instead of relying on `CURRENT_DATE`.
 */
export function todayInKarachi(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Compares two `YYYY-MM-DD` business dates without constructing Date objects. */
export function compareBusinessDates(a: string, b: string): number {
  return a.slice(0, 10).localeCompare(b.slice(0, 10));
}

export function isBusinessDateToday(date: string | null | undefined, today: string): boolean {
  return !!date && date.slice(0, 10) === today;
}

export function isBusinessDatePast(date: string | null | undefined, today: string): boolean {
  return !!date && date.slice(0, 10) < today;
}

export function isBusinessDateFuture(date: string | null | undefined, today: string): boolean {
  return !!date && date.slice(0, 10) > today;
}
