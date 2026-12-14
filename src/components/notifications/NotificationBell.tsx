"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  formatRelativeTime,
  notificationTypeLabel,
  type NotificationItem,
} from "@/lib/notifications";
import {
  getMyNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/actions/notifications.actions";

interface NotificationBellProps {
  /** Server-rendered first page. Omit it to let the bell load on mount. */
  initialItems?: NotificationItem[];
  initialUnread?: number;
  /**
   * `inline` is the dashboard header button; `sidebar` and `header` are the
   * icon buttons in the app chrome. They only differ in trigger styling and
   * which way the popover opens.
   */
  variant?: "inline" | "sidebar" | "header";
  className?: string;
}

/**
 * The single notification bell.
 *
 * Renders every notification type (renewal reminders, deal/task assignments,
 * invoice approvals, SLA escalations, system messages) from the persisted
 * `notifications` table. The list is scoped on the server by `user_id`; this
 * component never receives another user's rows and never sends a user id back.
 *
 * There is no polling: the list refreshes when the popover opens, after a
 * mutation, on window focus, and whenever a server refresh re-supplies
 * `initialItems`.
 */
export function NotificationBell({
  initialItems,
  initialUnread,
  variant = "inline",
  className,
}: NotificationBellProps) {
  const router = useRouter();
  const seeded = useRef(initialItems !== undefined);
  const mounted = useRef(true);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>(initialItems ?? []);
  const [unread, setUnread] = useState(initialUnread ?? 0);
  const [loading, setLoading] = useState(initialItems === undefined);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const res = await getMyNotificationsAction();
    if (!mounted.current) return;
    setLoading(false);
    if (res.error) {
      setError("Could not load notifications.");
      return;
    }
    if (res.data) {
      setItems(res.data.items);
      setUnread(res.data.unread);
      setError(null);
    }
  }, []);

  // A server refresh (router.refresh / navigation) re-supplies the initial
  // payload; keep the local copy in sync.
  useEffect(() => {
    if (initialItems !== undefined) {
      setItems(initialItems);
      setUnread(initialUnread ?? 0);
    }
  }, [initialItems, initialUnread]);

  useEffect(() => {
    mounted.current = true;
    if (!seeded.current) void refresh(true);

    // Refresh on return, but never on a timer: the previous derived bell polled
    // four tables every 60s per open tab.
    const onFocus = () => void refresh(true);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh(true);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted.current = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) void refresh();
  };

  const handleMarkAll = async () => {
    const res = await markAllNotificationsReadAction();
    if (res.error) return;
    const now = new Date().toISOString();
    setItems((prev) => prev.map((item) => ({ ...item, readAt: item.readAt ?? now })));
    setUnread(0);
    router.refresh();
  };

  const handleOpenItem = (item: NotificationItem) => {
    setOpen(false);
    if (item.readAt) return;
    const now = new Date().toISOString();
    setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, readAt: now } : row)));
    setUnread((prev) => Math.max(0, prev - 1));
    void markNotificationReadAction(item.id);
  };

  const isInline = variant === "inline";
  const side = variant === "sidebar" ? "right" : "bottom";
  const align = variant === "sidebar" ? "start" : "end";

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={isInline ? "outline" : "ghost"}
          size={isInline ? "sm" : "icon"}
          className={cn("relative", className)}
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications, none unread"}
        >
          <Bell className={isInline ? "h-3.5 w-3.5" : "h-4 w-4"} />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className={cn(
                "absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-semibold leading-none",
                isInline
                  ? "-right-1.5 -top-1.5 h-4 min-w-4 bg-rose-600 text-white"
                  : "bg-destructive text-destructive-foreground",
              )}
            >
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        side={side}
        align={align}
        sideOffset={variant === "sidebar" ? 8 : 6}
        className="w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                {unread} new
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => void handleMarkAll()}
            disabled={unread === 0}
          >
            <CheckCheck className="mr-1 h-3.5 w-3.5" />
            Mark all read
          </Button>
        </div>

        <div className="max-h-[min(26rem,60vh)] overflow-y-auto">
          {loading && items.length === 0 ? (
            <div className="space-y-2 p-3" aria-hidden="true">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex animate-pulse items-center gap-3">
                  <div className="h-7 w-7 shrink-0 rounded-full bg-muted" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-4/5 rounded bg-muted" />
                    <div className="h-2.5 w-1/2 rounded bg-muted" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
              <p className="text-sm text-muted-foreground">{error}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => void refresh()}
              >
                <RotateCw className="h-3.5 w-3.5" /> Retry
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm font-medium">You&apos;re all caught up</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Renewal reminders, assignments, approvals and SLA alerts appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href || "/dashboard"}
                    onClick={() => handleOpenItem(item)}
                    className={cn(
                      "block px-3 py-2.5 text-sm transition-colors hover:bg-muted/60",
                      !item.readAt && "bg-primary/[0.04]",
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={cn(
                          "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                          item.readAt ? "bg-transparent" : "bg-primary",
                        )}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate font-medium">{item.title}</span>
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                          {notificationTypeLabel(item.type)}
                        </div>
                        {item.body && (
                          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                            {item.body}
                          </p>
                        )}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t px-3 py-2">
          <Link
            href="/renewals/reminders"
            className="text-xs font-medium text-primary hover:underline"
          >
            View renewal reminders
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
