import { describe, expect, it } from "vitest";
import {
  formatRelativeTime,
  readStateKey,
  sortNotifications,
  summarizeNotifications,
  unreadNotifications,
  type AppNotification,
} from "./notifications";

function item(overrides: Partial<AppNotification>): AppNotification {
  return {
    id: "x",
    kind: "task",
    priority: "normal",
    title: "Title",
    description: null,
    href: "/tasks",
    occurredAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("sortNotifications", () => {
  it("puts urgent before high before normal", () => {
    const sorted = sortNotifications([
      item({ id: "n", priority: "normal" }),
      item({ id: "u", priority: "urgent" }),
      item({ id: "h", priority: "high" }),
    ]);
    expect(sorted.map((i) => i.id)).toEqual(["u", "h", "n"]);
  });

  it("orders newest first within a priority and does not mutate input", () => {
    const input = [
      item({ id: "old", occurredAt: "2026-01-01T00:00:00.000Z" }),
      item({ id: "new", occurredAt: "2026-03-01T00:00:00.000Z" }),
    ];
    expect(sortNotifications(input).map((i) => i.id)).toEqual(["new", "old"]);
    expect(input.map((i) => i.id)).toEqual(["old", "new"]);
  });
});

describe("unreadNotifications / summarizeNotifications", () => {
  const items = [
    item({ id: "a", kind: "sla" }),
    item({ id: "b", kind: "renewal" }),
    item({ id: "c", kind: "renewal" }),
  ];

  it("filters read ids", () => {
    expect(unreadNotifications(items, new Set(["a"])).map((i) => i.id)).toEqual(["b", "c"]);
  });

  it("counts unread per kind", () => {
    const summary = summarizeNotifications(items, new Set(["a"]));
    expect(summary.total).toBe(3);
    expect(summary.unread).toBe(2);
    expect(summary.byKind.renewal).toBe(2);
    expect(summary.byKind.sla).toBe(0);
  });
});

describe("readStateKey", () => {
  it("is scoped per user", () => {
    expect(readStateKey("abc")).toBe("ib-notif-read:abc");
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
