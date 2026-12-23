"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatRelativeTime, notificationTypeLabel, type NotificationItem } from "@/lib/notifications";
import {
  NOTIFICATION_SOUND_EVENT,
  NOTIFICATION_SOUND_KEY,
  consumeLoginPopupPending,
  getSoundEnabled,
  isLoginPopupShown,
  markLoginPopupShown,
  playNotificationChime,
  primeNotificationAudio,
  setSoundEnabled as persistSoundEnabled,
} from "@/lib/notification-client";
import {
  getMyNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  markNotificationsReadAction,
} from "@/actions/notifications.actions";

const FOCUS_THROTTLE_MS = 15_000;
const POLL_INTERVAL_MS = 15_000;

interface NotificationsContextValue {
  items: NotificationItem[];
  unread: number;
  loading: boolean;
  error: string | null;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  refresh: (options?: { silent?: boolean; force?: boolean }) => Promise<void>;
  markRead: (id: string) => void;
  markAllRead: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function useNotifications(): NotificationsContextValue {
  const context = useContext(NotificationsContext);
  if (!context) {
    throw new Error("useNotifications must be used inside NotificationsProvider");
  }
  return context;
}

interface NotificationsProviderProps {
  profileId: string;
  initialItems: NotificationItem[];
  initialUnread: number;
  children: ReactNode;
}

/**
 * Single shared notification store for the whole app shell.
 *
 * The shell mount used to render up to three bells (mobile header, sidebar,
 * dashboard page), each independently calling the server action on mount,
 * focus and visibility change. Now one provider owns the data, seeded by the
 * dashboard layout server render, polls only while the tab is visible, and
 * throttles focus/visibility refreshes. New unread items since the last known
 * set play a short chime when sound is enabled.
 */
export function NotificationsProvider({
  profileId,
  initialItems,
  initialUnread,
  children,
}: NotificationsProviderProps) {
  const router = useRouter();
  const mountedRef = useRef(true);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const lastFetchAtRef = useRef(0);
  const knownIdsRef = useRef<Set<string>>(new Set(initialItems.map((item) => item.id)));
  const hasLoadedRef = useRef(true);

  const [items, setItems] = useState<NotificationItem[]>(initialItems);
  const [unread, setUnread] = useState(initialUnread);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabledState] = useState(true);
  const [loginPopupOpen, setLoginPopupOpen] = useState(false);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  useEffect(() => {
    setSoundEnabledState(getSoundEnabled());
    const onStorage = (event: StorageEvent) => {
      if (event.key === NOTIFICATION_SOUND_KEY) setSoundEnabledState(getSoundEnabled());
    };
    const onCustom = () => setSoundEnabledState(getSoundEnabled());
    const prime = () => primeNotificationAudio();
    window.addEventListener("storage", onStorage);
    window.addEventListener(NOTIFICATION_SOUND_EVENT, onCustom);
    window.addEventListener("pointerdown", prime, { once: true });
    window.addEventListener("keydown", prime, { once: true });
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(NOTIFICATION_SOUND_EVENT, onCustom);
      window.removeEventListener("pointerdown", prime);
      window.removeEventListener("keydown", prime);
    };
  }, []);

  const setSoundEnabled = useCallback((enabled: boolean) => {
    persistSoundEnabled(enabled);
    setSoundEnabledState(enabled);
    if (enabled) primeNotificationAudio();
  }, []);

  const refresh = useCallback((options: { silent?: boolean; force?: boolean } = {}) => {
    const { silent = false, force = false } = options;
    if (!force && Date.now() - lastFetchAtRef.current < FOCUS_THROTTLE_MS) {
      return Promise.resolve();
    }
    if (inFlightRef.current) return inFlightRef.current;

    if (!silent) setLoading(true);
    lastFetchAtRef.current = Date.now();

    const run = (async () => {
      try {
        const res = await getMyNotificationsAction();
        if (!mountedRef.current) return;
        setLoading(false);
        if (res.error || !res.data) {
          setError("Could not load notifications.");
          return;
        }
        const data = res.data;
        const fresh = hasLoadedRef.current
          ? data.items.filter((item) => !item.readAt && !knownIdsRef.current.has(item.id))
          : [];
        knownIdsRef.current = new Set(data.items.map((item) => item.id));
        hasLoadedRef.current = true;
        setItems(data.items);
        setUnread(data.unread);
        setError(null);
        if (fresh.length > 0) {
          if (soundRef.current) playNotificationChime();
          // A notification sent while the user is online must interrupt them on
          // whichever page they are currently viewing.
          setLoginPopupOpen(true);
        }
      } catch {
        if (mountedRef.current) {
          setLoading(false);
          setError("Could not load notifications.");
        }
      } finally {
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = run;
    return run;
  }, []);

  // Keep local state in sync when a server render (navigation / refresh)
  // supplies a newer payload, without resetting on identical arrays.
  const serverSignature = useMemo(
    () =>
      `${initialUnread}:${initialItems
        .map((item) => `${item.id}:${item.readAt ?? ""}`)
        .join(",")}`,
    [initialItems, initialUnread],
  );
  const lastServerSignatureRef = useRef(serverSignature);
  useEffect(() => {
    if (serverSignature === lastServerSignatureRef.current) return;
    lastServerSignatureRef.current = serverSignature;
    knownIdsRef.current = new Set(initialItems.map((item) => item.id));
    hasLoadedRef.current = true;
    setItems(initialItems);
    setUnread(initialUnread);
    setError(null);
  }, [serverSignature, initialItems, initialUnread]);

  useEffect(() => {
    mountedRef.current = true;
    const onFocus = () => {
      if (document.visibilityState === "visible") void refresh({ silent: true });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh({ silent: true });
    };
    const onOnline = () => void refresh({ silent: true, force: true });
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh({ silent: true });
    }, POLL_INTERVAL_MS);

    return () => {
      mountedRef.current = false;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const markRead = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((item) => item.id === id);
      if (!target || target.readAt) return;
      const now = new Date().toISOString();
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, readAt: now } : item)));
      setUnread((prev) => Math.max(0, prev - 1));
      void markNotificationReadAction(id).then((res) => {
        if (res.error) void refresh({ silent: true, force: true });
      });
    },
    [refresh],
  );

  const markAllRead = useCallback(async () => {
    const res = await markAllNotificationsReadAction();
    if (res.error) return;
    const now = new Date().toISOString();
    setItems((prev) => prev.map((item) => ({ ...item, readAt: item.readAt ?? now })));
    setUnread(0);
    router.refresh();
  }, [router]);

  const dismissLoginPopup = useCallback(() => {
    setLoginPopupOpen(false);
    markLoginPopupShown(profileId);
    consumeLoginPopupPending();

    // Pressing OK acknowledges every unread item shown in the popup. The server
    // action records one activity-log entry per notification that transitions
    // to read, so repeated clicks never duplicate history.
    const shownUnreadIds = itemsRef.current
      .filter((item) => !item.readAt)
      .slice(0, 6)
      .map((item) => item.id);
    if (shownUnreadIds.length > 0) {
      const idSet = new Set(shownUnreadIds);
      const now = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) =>
          idSet.has(item.id) ? { ...item, readAt: item.readAt ?? now } : item,
        ),
      );
      setUnread((prev) => Math.max(0, prev - shownUnreadIds.length));
      void markNotificationsReadAction(shownUnreadIds).then((res) => {
        if (res.error) void refresh({ silent: true, force: true });
        else router.refresh();
      });
    }
  }, [profileId, refresh, router]);

  // Show pending reminders once after a fresh login (or the first visit in this
  // browser) when there are unread notifications to review.
  const loginPopupCheckedRef = useRef(false);
  useEffect(() => {
    if (loginPopupCheckedRef.current) return;
    loginPopupCheckedRef.current = true;
    const pendingLogin = consumeLoginPopupPending();
    const alreadyShown = isLoginPopupShown(profileId);
    const hasUnread = initialUnread > 0 || initialItems.some((item) => !item.readAt);
    if (hasUnread && (pendingLogin || !alreadyShown)) {
      setLoginPopupOpen(true);
    }
  }, [initialItems, initialUnread, profileId]);

  const reminderItems = useMemo(() => {
    const unreadItems = items.filter((item) => !item.readAt);
    return (unreadItems.length > 0 ? unreadItems : items).slice(0, 6);
  }, [items]);

  const value = useMemo<NotificationsContextValue>(
    () => ({
      items,
      unread,
      loading,
      error,
      soundEnabled,
      setSoundEnabled,
      refresh,
      markRead,
      markAllRead,
    }),
    [
      items,
      unread,
      loading,
      error,
      soundEnabled,
      setSoundEnabled,
      refresh,
      markRead,
      markAllRead,
    ],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      <Dialog
        open={loginPopupOpen}
        onOpenChange={(open) => {
          if (!open) dismissLoginPopup();
        }}
      >
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg p-4 sm:p-6">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
              <BellRing className="h-4 w-4 shrink-0 text-primary" />
              Notifications
            </DialogTitle>
            <DialogDescription>
              {unread > 0
                ? `You have ${unread} unread notification${unread === 1 ? "" : "s"}. Press OK to acknowledge and close.`
                : "Please review these notifications."}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[50vh] divide-y divide-border overflow-y-auto rounded-md border">
            {reminderItems.length === 0 ? (
              <p className="px-3 py-5 text-center text-sm text-muted-foreground">
                No pending reminders.
              </p>
            ) : (
              reminderItems.map((item) => (
                <Link
                  key={item.id}
                  href={item.href || "/dashboard"}
                  onClick={() => {
                    dismissLoginPopup();
                  }}
                  className="block px-3 py-2.5 transition-colors hover:bg-muted/60"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {item.title}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                    {notificationTypeLabel(item.type)}
                  </div>
                  {item.body && (
                    <p className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground">
                      {item.body}
                    </p>
                  )}
                </Link>
              ))
            )}
          </div>

          {unread > reminderItems.length && (
            <p className="text-xs text-muted-foreground">
              +{unread - reminderItems.length} more unread notification
              {unread - reminderItems.length === 1 ? "" : "s"} in the bell.
            </p>
          )}

          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              type="button"
              className="w-full sm:w-auto sm:min-w-24"
              onClick={dismissLoginPopup}
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </NotificationsContext.Provider>
  );
}
