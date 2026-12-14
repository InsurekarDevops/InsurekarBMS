import { describe, expect, it } from "vitest";
import {
  formatRelativeTime,
  isNotificationType,
  notificationTypeHref,
  notificationTypeLabel,
  todayInKarachi,
} from "./notifications";

describe("notification catalog", () => {
  it("recognises known types and falls back for unknown ones", () => {
    expect(isNotificationType("renewal_reminder")).toBe(true);
    expect(isNotificationType("nope")).toBe(false);
    expect(notificationTypeLabel("renewal_reminder")).toBe("Renewal reminder");
    expect(notificationTypeLabel("nope")).toBe("Notification");
    expect(notificationTypeHref("renewal_reminder")).toBe("/renewals/reminders");
    expect(notificationTypeHref("nope")).toBe("/dashboard");
  });
});

describe("todayInKarachi", () => {
  it("returns the Pakistan calendar date, not the UTC one", () => {
    // 2026-06-01T20:30Z is already 2026-06-02 01:30 in Karachi (UTC+5).
    expect(todayInKarachi(new Date("2026-06-01T20:30:00.000Z"))).toBe("2026-06-02");
    // 2026-06-01T18:59Z is still 2026-06-01 23:59 in Karachi.
    expect(todayInKarachi(new Date("2026-06-01T18:59:00.000Z"))).toBe("2026-06-01");
  });
});

describe("formatRelativeTime", () => {
  const now = Date.parse("2026-06-01T12:00:00.000Z");

  it("formats minutes, hours, days and weeks", () => {
    expect(formatRelativeTime("2026-06-01T11:59:30.000Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-06-01T11:45:00.000Z", now)).toBe("15m ago");
    expect(formatRelativeTime("2026-06-01T08:00:00.000Z", now)).toBe("4h ago");
    expect(formatRelativeTime("2026-05-29T12:00:00.000Z", now)).toBe("3d ago");
    expect(formatRelativeTime("2026-05-01T12:00:00.000Z", now)).toBe("4w ago");
  });

  it("never returns a negative time for future timestamps", () => {
    expect(formatRelativeTime("2026-07-01T12:00:00.000Z", now)).toBe("just now");
  });

  it("returns an empty string for invalid input", () => {
    expect(formatRelativeTime("not-a-date", now)).toBe("");
  });
});
