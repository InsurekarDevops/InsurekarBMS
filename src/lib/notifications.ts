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
