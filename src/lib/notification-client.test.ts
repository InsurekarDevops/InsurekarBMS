import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class MemoryStorage {
  private store = new Map<string, string>();
  get length() {
    return this.store.size;
  }
  clear() {
    this.store.clear();
  }
  getItem(key: string) {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  key(index: number) {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
}

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

function setGlobal(name: "window" | "localStorage", value: unknown) {
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
}

function restoreGlobal(name: "window" | "localStorage", descriptor?: PropertyDescriptor) {
  if (descriptor) Object.defineProperty(globalThis, name, descriptor);
  else delete (globalThis as Record<string, unknown>)[name];
}

let storage: MemoryStorage;
let dispatchEvent: ReturnType<typeof vi.fn>;

beforeEach(() => {
  storage = new MemoryStorage();
  dispatchEvent = vi.fn();
  setGlobal("localStorage", storage);
  setGlobal("window", { dispatchEvent });
});

afterEach(() => {
  restoreGlobal("window", originalWindowDescriptor);
  restoreGlobal("localStorage", originalStorageDescriptor);
  vi.resetModules();
});

describe("notification client preferences", () => {
  it("defaults notification sound on and persists mute/unmute", async () => {
    const {
      NOTIFICATION_SOUND_EVENT,
      getSoundEnabled,
      setSoundEnabled,
    } = await import("./notification-client");

    expect(getSoundEnabled()).toBe(true);
    setSoundEnabled(false);
    expect(storage.getItem("ib:notif-sound")).toBe("0");
    expect(getSoundEnabled()).toBe(false);
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect((dispatchEvent.mock.calls[0][0] as Event).type).toBe(NOTIFICATION_SOUND_EVENT);

    setSoundEnabled(true);
    expect(getSoundEnabled()).toBe(true);
  });

  it("tracks the login reminder popup pending flag across the sign-in redirect", async () => {
    const {
      LOGIN_POPUP_PENDING_KEY,
      consumeLoginPopupPending,
      markLoginPopupPending,
    } = await import("./notification-client");

    expect(consumeLoginPopupPending()).toBe(false);
    markLoginPopupPending();
    expect(storage.getItem(LOGIN_POPUP_PENDING_KEY)).toBe("1");
    expect(consumeLoginPopupPending()).toBe(true);
    expect(storage.getItem(LOGIN_POPUP_PENDING_KEY)).toBeNull();
    expect(consumeLoginPopupPending()).toBe(false);
  });

  it("stores the dismissed state per profile", async () => {
    const {
      isLoginPopupShown,
      loginPopupShownKey,
      markLoginPopupShown,
    } = await import("./notification-client");

    expect(isLoginPopupShown("profile-a")).toBe(false);
    markLoginPopupShown("profile-a");
    expect(storage.getItem(loginPopupShownKey("profile-a"))).toBe("1");
    expect(isLoginPopupShown("profile-a")).toBe(true);
    expect(isLoginPopupShown("profile-b")).toBe(false);
  });
});

describe("notification chime", () => {
  it("resumes the audio context and plays a two-note chime", async () => {
    const resumed = vi.fn().mockResolvedValue(undefined);
    const started: number[] = [];
    const stopped: number[] = [];
    const frequencies: number[] = [];
    const gains: number[] = [];
    class FakeAudioContext {
      state = "suspended";
      currentTime = 0;
      destination = {};
      resume = resumed;
      createOscillator() {
        return {
          type: "sine",
          frequency: {
            set value(v: number) {
              frequencies.push(v);
            },
          },
          connect: vi.fn(),
          start: (when: number) => started.push(when),
          stop: (when: number) => stopped.push(when),
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: (v: number) => gains.push(v),
          },
          connect: vi.fn(),
        };
      }
    }
    const fakeWindow = { dispatchEvent, AudioContext: FakeAudioContext };
    setGlobal("window", fakeWindow);

    const { playNotificationChime, primeNotificationAudio } = await import(
      "./notification-client"
    );

    primeNotificationAudio();
    playNotificationChime();

    expect(resumed).toHaveBeenCalled();
    expect(frequencies).toEqual([880, 1174.66]);
    expect(started).toEqual([0, 0.14]);
    expect(stopped).toEqual([0.26, 0.4]);
    expect(gains.filter((g) => g === 0.12)).toHaveLength(2);
    expect(gains.filter((g) => g === 0.0001)).toHaveLength(2);
  });

  it("never throws when audio is unavailable", async () => {
    setGlobal("window", { dispatchEvent });
    const { primeNotificationAudio, playNotificationChime } = await import(
      "./notification-client"
    );
    expect(() => primeNotificationAudio()).not.toThrow();
    expect(() => playNotificationChime()).not.toThrow();
  });
});
