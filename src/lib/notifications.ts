/**
 * Client-safe notification helpers.
 *
 * Notifications are persisted in the `notifications` table: the server resolves
 * the recipient and calls `pushNotifications()`, and a single bell component
 * renders the rows. There is no derived feed, no client-side polling and no
 * per-browser read state — unread status lives in the row itself.
 */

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
  manual: {
    label: "Notification",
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
 * The database stores plain `date` columns, so "is this record due?" must be
 * decided by the business day in Pakistan, not by the server's UTC clock.
 * Never use `new Date().toISOString().slice(0, 10)` for a business date — it
 * returns yesterday between 00:00 and 04:59 PKT.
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
