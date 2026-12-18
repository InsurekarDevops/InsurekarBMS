/**
 * Client-only notification preferences, login-reminder markers and chime.
 *
 * Kept in browser storage so toggling sound never costs a database round-trip
 * and follows the user across dashboard navigations in this browser.
 */

export const NOTIFICATION_SOUND_KEY = "ib:notif-sound";
export const NOTIFICATION_SOUND_EVENT = "ib:notif-sound-change";
export const LOGIN_POPUP_PENDING_KEY = "crm:notif-login-popup-pending";

export function loginPopupShownKey(profileId: string): string {
  return `crm:notif-login-popup-shown:${profileId}`;
}

export function markLoginPopupPending(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOGIN_POPUP_PENDING_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function consumeLoginPopupPending(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const pending = localStorage.getItem(LOGIN_POPUP_PENDING_KEY) === "1";
    if (pending) localStorage.removeItem(LOGIN_POPUP_PENDING_KEY);
    return pending;
  } catch {
    return false;
  }
}

export function isLoginPopupShown(profileId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(loginPopupShownKey(profileId)) === "1";
  } catch {
    return false;
  }
}

export function markLoginPopupShown(profileId: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(loginPopupShownKey(profileId), "1");
  } catch {
    /* ignore */
  }
}

export function getSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(NOTIFICATION_SOUND_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(NOTIFICATION_SOUND_KEY, enabled ? "1" : "0");
    window.dispatchEvent(new Event(NOTIFICATION_SOUND_EVENT));
  } catch {
    /* ignore */
  }
}

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  return audioContext;
}

/** Called on the first user gesture so later notification chimes are allowed. */
export function primeNotificationAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  } catch {
    /* ignore */
  }
}

/** Short two-note chime generated with Web Audio (no network request or asset). */
export function playNotificationChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    const startBase = ctx.currentTime;
    [880, 1174.66].forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency;
      const start = startBase + index * 0.14;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  } catch {
    /* Audio blocked or unavailable; never interrupt notifications. */
  }
}
