"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  FileCheck2,
  RefreshCw,
  RotateCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  formatRelativeTime,
  readStateKey,
  sortNotifications,
  unreadNotifications,
  NOTIFICATION_KIND_LABEL,
  type AppNotification,
  type NotificationKind,
} from "@/lib/notifications";

const POLL_MS = 60_000;

const KIND_ICON: Record<NotificationKind, typeof Bell> = {
  sla: AlertTriangle,
  task: CalendarClock,
  approval: FileCheck2,
  renewal: RefreshCw,
};

const KIND_CHIP: Record<NotificationKind, string> = {
  sla: "bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400",
  task: "bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400",
  approval: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  renewal: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
};

function loadReadIds(profileId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(readStateKey(profileId));
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return new Set(
      Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [],
    );
  } catch {
    return new Set();
  }
}

function saveReadIds(profileId: string, ids: Set<string>) {
  try {
    window.localStorage.setItem(
      readStateKey(profileId),
      JSON.stringify([...ids].slice(-500)),
    );
  } catch {
    /* storage disabled / quota — read state simply won't persist */
  }
}

export function NotificationBell({
  profileId,
  variant = "sidebar",
  className,
}: {
  profileId: string;
  /** `sidebar` opens to the right of the rail, `header` opens below the mobile bar. */
  variant?: "sidebar" | "header";
  className?: string;
}) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { items?: AppNotification[] };
      if (!mounted.current) return;
      setItems(sortNotifications(Array.isArray(data.items) ? data.items : []));
      setError(null);
    } catch {
      if (!mounted.current) return;
      setError("Could not load notifications.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    setReadIds(loadReadIds(profileId));
    void load();

    const onFocus = () => void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = window.setInterval(() => void load(), POLL_MS);

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load, profileId]);

  const persist = useCallback(
    (next: Set<string>) => {
      setReadIds(new Set(next));
      saveReadIds(profileId, next);
    },
    [profileId],
  );

  const markRead = useCallback(
    (id: string) => {
      setReadIds((current) => {
        if (current.has(id)) return current;
        const next = new Set(current);
        next.add(id);
        saveReadIds(profileId, next);
        return next;
      });
    },
    [profileId],
  );

  const markAllRead = useCallback(() => {
    const next = new Set(readIds);
    for (const item of items) next.add(item.id);
    persist(next);
  }, [items, persist, readIds]);

  const unread = unreadNotifications(items, readIds);
  const unreadCount = unread.length;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("relative", className)}
          aria-label={
            unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"
          }
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        side={variant === "sidebar" ? "right" : "bottom"}
        align={variant === "sidebar" ? "start" : "end"}
        sideOffset={variant === "sidebar" ? 8 : 6}
        className="w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Notifications</span>
            {unreadCount > 0 && (
              <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                {unreadCount} new
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={unreadCount === 0}
            onClick={markAllRead}
          >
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
                onClick={() => {
                  setLoading(true);
                  void load();
                }}
              >
                <RotateCw className="h-3.5 w-3.5" /> Retry
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm font-medium">You&apos;re all caught up</p>
              <p className="mt-1 text-xs text-muted-foreground">
                SLA breaches, due tasks, approvals and upcoming renewals appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {items.map((item) => {
                const Icon = KIND_ICON[item.kind];
                const isUnread = !readIds.has(item.id);
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={() => {
                        markRead(item.id);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex gap-3 px-3 py-2.5 transition-colors hover:bg-muted/60",
                        isUnread && "bg-primary/[0.04]",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full",
                          KIND_CHIP[item.kind],
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start gap-2">
                          <span
                            className={cn(
                              "line-clamp-2 text-sm",
                              isUnread ? "font-medium" : "font-normal",
                            )}
                          >
                            {item.title}
                          </span>
                          {isUnread && (
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary">
                              <span className="sr-only">Unread</span>
                            </span>
                          )}
                        </span>
                        {item.description && (
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {item.description}
                          </span>
                        )}
                        <span className="mt-1 block text-[11px] text-muted-foreground">
                          {NOTIFICATION_KIND_LABEL[item.kind]} ·{" "}
                          {formatRelativeTime(item.occurredAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
