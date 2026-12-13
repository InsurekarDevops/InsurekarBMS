"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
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
  initialItems: NotificationItem[];
  initialUnread: number;
}

/**
 * Dashboard notification bell.
 *
 * Renders every notification type (renewal reminders, deal/task assignments,
 * invoice approvals, SLA escalations, system messages). The list is scoped on
 * the server by `user_id`; this component never receives another user's rows
 * and never sends a user id back.
 */
export function NotificationBell({ initialItems, initialUnread }: NotificationBellProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>(initialItems);
  const [unread, setUnread] = useState(initialUnread);
  const [loading, setLoading] = useState(false);

  // A server refresh (router.refresh / navigation) re-supplies the initial
  // payload; keep the local copy in sync without polling.
  useEffect(() => {
    setItems(initialItems);
    setUnread(initialUnread);
  }, [initialItems, initialUnread]);

  const refresh = async () => {
    setLoading(true);
    const res = await getMyNotificationsAction();
    setLoading(false);
    if (res.data) {
      setItems(res.data.items);
      setUnread(res.data.unread);
    }
  };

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
    if (item.readAt) return;
    const now = new Date().toISOString();
    setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, readAt: now } : row)));
    setUnread((prev) => Math.max(0, prev - 1));
    void markNotificationReadAction(item.id);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="relative"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications, none unread"}
        >
          <Bell className="h-3.5 w-3.5" />
          {unread > 0 && (
            <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-semibold leading-none text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <div className="text-sm font-semibold">Notifications</div>
          <Button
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

        <div className="max-h-80 overflow-y-auto">
          {loading && items.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-muted-foreground">Loading...</div>
          ) : items.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-muted-foreground">
              You&apos;re all caught up.
            </div>
          ) : (
            <ul className="divide-y">
              {items.map((item) => {
                const href = item.href || "/dashboard";
                return (
                  <li key={item.id}>
                    <Link
                      href={href}
                      onClick={() => handleOpenItem(item)}
                      className={cn(
                        "block px-3 py-2.5 text-sm transition-colors hover:bg-muted/60",
                        !item.readAt && "bg-sky-50/60",
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <span
                          className={cn(
                            "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                            item.readAt ? "bg-transparent" : "bg-sky-600",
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
                );
              })}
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
