/**
 * Shared idle-timeout rules for the browser and the edge middleware.
 *
 * Keep this file dependency-free: `src/proxy.ts` imports it in the edge
 * runtime, while `SessionTimeout.tsx` imports it in the browser.
 */

export const IDLE_LIMIT_MS = 15 * 60 * 1000;
export const WARNING_MS = 60 * 1000;

/**
 * Timestamp (epoch ms) of the last real user interaction.
 *
 * Written by the browser on activity and read by `src/proxy.ts` before the
 * dashboard renders. It is not a credential — it only carries the idle
 * deadline — so it is intentionally readable/writable from JS.
 */
export const ACTIVITY_COOKIE_NAME = "crm_activity";
/** The value carries the deadline, so let the cookie outlive the idle limit. */
export const ACTIVITY_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export interface IdleEvaluation {
  status: "active" | "warning" | "expired";
  secondsLeft: number;
}

/** Evaluates whether an idle session is active, in warning countdown, or expired. */
export function evaluateIdleState(
  now: number,
  lastActivity: number,
  idleLimitMs = IDLE_LIMIT_MS,
  warningMs = WARNING_MS,
): IdleEvaluation {
  const idle = Math.max(0, now - lastActivity);
  if (idle >= idleLimitMs) {
    return { status: "expired", secondsLeft: 0 };
  }
  if (idle >= idleLimitMs - warningMs) {
    return {
      status: "warning",
      secondsLeft: Math.max(0, Math.ceil((idleLimitMs - idle) / 1000)),
    };
  }
  return {
    status: "active",
    secondsLeft: Math.ceil((idleLimitMs - idle) / 1000),
  };
}
