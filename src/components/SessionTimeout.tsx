"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth, useClerk } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ACTIVITY_COOKIE_MAX_AGE_SECONDS,
  ACTIVITY_COOKIE_NAME,
  IDLE_LIMIT_MS,
  WARNING_MS,
  evaluateIdleState,
  type IdleEvaluation,
} from "@/lib/session-idle";

export { IDLE_LIMIT_MS, WARNING_MS, evaluateIdleState };
export type { IdleEvaluation };

export const LAST_ACTIVITY_KEY = "crm:last-activity";
export const EXPIRED_FLAG_KEY = "crm:session-expired";
const LOGOUT_KEY = "crm:logout-broadcast";
const EVENTS = [
  "mousedown",
  "keydown",
  "wheel",
  "touchstart",
  "scroll",
  "pointermove",
] as const;

/**
 * Mirrors the idle timestamp into a cookie so `src/proxy.ts` can reject a
 * refresh after the limit *before* the dashboard renders. Without it the
 * server had no idea the session was idle and painted the dashboard first,
 * then the client bounced to /sign-in.
 */
function writeActivityCookie(value: string) {
  if (typeof document === "undefined") return;
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${ACTIVITY_COOKIE_NAME}=${encodeURIComponent(value)}; Max-Age=${ACTIVITY_COOKIE_MAX_AGE_SECONDS}; Path=/; SameSite=Lax${secure}`;
  } catch {
    /* ignore */
  }
}

function clearActivityCookie() {
  if (typeof document === "undefined") return;
  try {
    document.cookie = `${ACTIVITY_COOKIE_NAME}=; Max-Age=0; Path=/; SameSite=Lax`;
  } catch {
    /* ignore */
  }
}

/** Records the current timestamp as the latest user activity in localStorage and the middleware cookie. */
export function markActivityNow() {
  if (typeof window === "undefined") return;
  const now = Date.now();
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
  } catch {
    /* ignore */
  }
  writeActivityCookie(String(now));
}

/** Clears the stored user activity timestamp from localStorage and the middleware cookie. */
export function clearActivityTimestamp() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LAST_ACTIVITY_KEY);
  } catch {
    /* ignore */
  }
  clearActivityCookie();
}

/** Clears activity and notifies other open tabs of a manual sign-out. */
export function broadcastManualLogout() {
  clearActivityTimestamp();
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOGOUT_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

/** Reads and clears the session-expired flag set during automatic idle logout. */
export function consumeExpiredFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const flagged = localStorage.getItem(EXPIRED_FLAG_KEY) === "1";
    if (flagged) {
      localStorage.removeItem(EXPIRED_FLAG_KEY);
    }
    return flagged;
  } catch {
    return false;
  }
}

function readCookieActivity(): number | null {
  if (typeof document === "undefined") return null;
  try {
    const entry = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${ACTIVITY_COOKIE_NAME}=`));
    if (!entry) return null;
    const v = Number(decodeURIComponent(entry.slice(ACTIVITY_COOKIE_NAME.length + 1)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function readLast(): number | null {
  if (typeof window === "undefined") return null;
  let stored: number | null = null;
  try {
    const v = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
    stored = Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    stored = null;
  }
  const cookie = readCookieActivity();
  // Take the newest of the two so a cleared localStorage (or a timestamp
  // written by another tab) cannot make an idle session look active.
  if (stored === null) return cookie;
  if (cookie === null) return stored;
  return Math.max(stored, cookie);
}

/** Inactivity timeout, synchronized across tabs via localStorage and backed by Clerk. */
export function SessionTimeout() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { signOut } = useClerk();
  const [warn, setWarn] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(WARNING_MS / 1000));
  const [staying, setStaying] = useState(false);
  const done = useRef(false);
  const lastWrite = useRef(0);

  const logout = useCallback(
    async (expired: boolean) => {
      if (done.current) return;
      done.current = true;
      clearActivityTimestamp();
      try {
        if (expired) localStorage.setItem(EXPIRED_FLAG_KEY, "1");
        localStorage.setItem(LOGOUT_KEY, String(Date.now()));
      } catch {
        /* ignore */
      }
      await signOut({ redirectUrl: "/sign-in" }).catch(() => undefined);
      if (typeof window !== "undefined") {
        window.location.replace("/sign-in");
      }
    },
    [signOut],
  );

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;

    const last = readLast();
    if (last !== null && evaluateIdleState(Date.now(), last).status === "expired") {
      void logout(true);
      return;
    }
    if (last === null) markActivityNow();

    const onActivity = () => {
      if (done.current) return;
      const now = Date.now();
      const l = readLast() ?? now;
      // While the warning is open, only the explicit buttons extend the session.
      if (evaluateIdleState(now, l).status !== "active") return;
      if (now - lastWrite.current > 1000) {
        lastWrite.current = now;
        markActivityNow();
      }
    };
    EVENTS.forEach((e) =>
      window.addEventListener(e, onActivity, { passive: true }),
    );

    const tick = window.setInterval(() => {
      const l = readLast() ?? Date.now();
      const state = evaluateIdleState(Date.now(), l);
      if (state.status === "expired") {
        void logout(true);
        return;
      }
      if (state.status === "warning") {
        setWarn(true);
        setSecondsLeft(state.secondsLeft);
      } else {
        setWarn(false);
      }
    }, 1000);

    const onStorage = (e: StorageEvent) => {
      if (e.key === LOGOUT_KEY && !done.current) {
        done.current = true;
        void signOut({ redirectUrl: "/sign-in" })
          .catch(() => undefined)
          .finally(() => window.location.replace("/sign-in"));
        return;
      }
      if (e.key === LAST_ACTIVITY_KEY) {
        const l = readLast() ?? Date.now();
        if (evaluateIdleState(Date.now(), l).status === "active") {
          setWarn(false);
        }
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      EVENTS.forEach((e) => window.removeEventListener(e, onActivity));
      window.clearInterval(tick);
      window.removeEventListener("storage", onStorage);
    };
  }, [isLoaded, isSignedIn, logout, signOut]);

  const stay = async () => {
    if (staying || done.current) return;
    setStaying(true);
    try {
      const token = await getToken({ skipCache: true });
      if (!token) {
        await logout(true);
        return;
      }
      markActivityNow();
      setWarn(false);
    } catch {
      await logout(true);
    } finally {
      setStaying(false);
    }
  };

  return (
    <Dialog
      open={warn}
      onOpenChange={() => {
        /* explicit choice required */
      }}
    >
      <DialogContent
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Session timeout</DialogTitle>
          <DialogDescription>
            Your session is about to expire due to inactivity. You will be
            logged out in {secondsLeft} seconds.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => void logout(false)}>
            Log Out
          </Button>
          <Button disabled={staying} onClick={() => void stay()}>
            Stay Logged In
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
