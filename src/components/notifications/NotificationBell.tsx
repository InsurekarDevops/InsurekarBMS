"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, RotateCw, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  formatRelativeTime,
  notificationTypeLabel,
  type NotificationItem,
} from "@/lib/notifications";
import { useNotifications } from "@/components/notifications/NotificationsProvider";

interface NotificationBellProps {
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
 * `notifications` table. Data is owned by the shared NotificationsProvider so
 * multiple bell mounts do not each fetch the same rows.
 */
export function NotificationBell({
  variant = "inline",
  className,
}: NotificationBellProps) {
  const {
    items,
    unread,
    loading,
    error,
    soundEnabled,
    setSoundEnabled,
    refresh,
    markRead,
    markAllRead,
  } = useNotifications();
  const [open, setOpen] = useState(false);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) void refresh({ force: true });
  };

  const handleMarkAll = async () => {
    await markAllRead();
  };

  const handleOpenItem = (item: NotificationItem) => {
    setOpen(false);
    markRead(item.id);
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
                "absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-xs font-semibold leading-none",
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
        collisionPadding={8}
        className="w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden p-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && (
              <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">
                {unread} new
              </span>
            )}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              onClick={() => setSoundEnabled(!soundEnabled)}
              aria-label={
                soundEnabled ? "Mute notification sound" : "Enable notification sound"
              }
              title={soundEnabled ? "Notification sound on" : "Notification sound off"}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => void handleMarkAll()}
              disabled={unread === 0}
              aria-label="Mark all notifications as read"
              title="Mark all read"
            >
              <CheckCheck className="h-3.5 w-3.5 sm:mr-1" />
              <span className="hidden sm:inline">Mark all read</span>
            </Button>
          </div>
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
                onClick={() => void refresh({ force: true })}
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
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs uppercase tracking-wide text-muted-foreground">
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
