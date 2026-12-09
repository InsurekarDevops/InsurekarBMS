import { describe, expect, it } from "vitest";
import {
  buildTicketNumber,
  canDeleteTicket,
  canUpdateTicketStatus,
  canViewTicket,
  computeSlaDueAt,
  isSlaBreached,
  type TicketAccessRow,
  type TicketAccessScope,
} from "./service-desk";

const scope = (overrides: Partial<TicketAccessScope>): TicketAccessScope => ({
  all: false,
  role: "do",
  profileId: "user-1",
  teamId: null,
  ledTeamIds: [],
  ...overrides,
});

const ticket = (overrides: Partial<TicketAccessRow>): TicketAccessRow => ({
  createdBy: "user-1",
  assignedTo: null,
  assignedTeamId: null,
  ...overrides,
});

describe("computeSlaDueAt", () => {
  it("adds the priority-specific SLA window", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    expect(computeSlaDueAt("critical", from).toISOString()).toBe("2026-01-01T02:00:00.000Z");
    expect(computeSlaDueAt("high", from).toISOString()).toBe("2026-01-01T04:00:00.000Z");
    expect(computeSlaDueAt("medium", from).toISOString()).toBe("2026-01-01T08:00:00.000Z");
    expect(computeSlaDueAt("low", from).toISOString()).toBe("2026-01-02T00:00:00.000Z");
  });

  it("prefers the configured hours override", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    expect(computeSlaDueAt("high", from, { high: 12 }).toISOString()).toBe(
      "2026-01-01T12:00:00.000Z",
    );
  });
});

describe("isSlaBreached", () => {
  const now = new Date("2026-01-10T12:00:00.000Z");

  it("is false without an SLA due date", () => {
    expect(isSlaBreached({ slaDueAt: null, status: "open" }, now)).toBe(false);
  });

  it("is false while the due date is in the future", () => {
    expect(isSlaBreached({ slaDueAt: "2026-01-10T13:00:00.000Z", status: "open" }, now)).toBe(
      false,
    );
  });

  it("is true for active tickets past the due date", () => {
    expect(
      isSlaBreached({ slaDueAt: "2026-01-10T11:00:00.000Z", status: "in_progress" }, now),
    ).toBe(true);
  });

  it("is false for resolved/closed tickets even when late", () => {
    expect(isSlaBreached({ slaDueAt: "2026-01-01T00:00:00.000Z", status: "resolved" }, now)).toBe(
      false,
    );
    expect(isSlaBreached({ slaDueAt: "2026-01-01T00:00:00.000Z", status: "closed" }, now)).toBe(
      false,
    );
  });
});

describe("buildTicketNumber", () => {
  it("produces a stable TKT-YYMMDD-XXXX format", () => {
    const now = new Date("2026-03-09T10:00:00.000Z");
    expect(buildTicketNumber(now, () => 0)).toBe("TKT-260309-0000");
  });

  it("is case-normalised and random-suffixed", () => {
    const now = new Date("2026-12-31T23:00:00.000Z");
    const first = buildTicketNumber(now, () => 0.123456);
    const second = buildTicketNumber(now, () => 0.987654);
    expect(first).toMatch(/^TKT-\d{6}-[0-9A-Z]{4}$/);
    expect(second).toMatch(/^TKT-\d{6}-[0-9A-Z]{4}$/);
    expect(first).not.toBe(second);
  });

  it("clamps out-of-range random values instead of producing 5 characters", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    expect(buildTicketNumber(now, () => 1)).toBe("TKT-260101-ZZZZ");
  });
});

describe("canViewTicket", () => {
  it("lets admins and management view anything", () => {
    const stranger = ticket({ createdBy: "someone-else" });
    expect(canViewTicket(scope({ role: "admin", all: true }), stranger)).toBe(true);
    expect(canViewTicket(scope({ role: "management", all: true }), stranger)).toBe(true);
  });

  it("lets a DO view tickets they created or are assigned", () => {
    const doScope = scope({});
    expect(canViewTicket(doScope, ticket({ createdBy: "user-1" }))).toBe(true);
    expect(canViewTicket(doScope, ticket({ assignedTo: "user-1" }))).toBe(true);
    expect(canViewTicket(doScope, ticket({ createdBy: "other" }))).toBe(false);
  });

  it("scopes team leads to their led teams and own tickets", () => {
    const leadScope = scope({ role: "team_lead", teamId: "team-a", ledTeamIds: ["team-a"] });
    expect(canViewTicket(leadScope, ticket({ assignedTeamId: "team-a" }))).toBe(true);
    expect(canViewTicket(leadScope, ticket({ createdBy: "other", assignedTeamId: "team-b" }))).toBe(
      false,
    );
    expect(
      canViewTicket(leadScope, ticket({ createdBy: "user-1", assignedTeamId: "team-b" })),
    ).toBe(true);
  });

  it("uses the single team id when ledTeamIds is empty", () => {
    const leadScope = scope({ role: "team_lead", teamId: "team-a" });
    expect(canViewTicket(leadScope, ticket({ assignedTeamId: "team-a" }))).toBe(true);
  });

  it("lets assignees update a ticket they did not create", () => {
    const doScope = scope({});
    const assigned = ticket({ createdBy: "other", assignedTo: "user-1" });
    expect(canUpdateTicketStatus(doScope, assigned)).toBe(true);
  });
});

describe("canDeleteTicket", () => {
  it("allows privileged roles to delete any ticket", () => {
    const admin = scope({ role: "admin", all: true });
    expect(canDeleteTicket(admin, ticket({ createdBy: "other" }))).toBe(true);
  });

  it("allows a DO to delete only their own ticket", () => {
    const doScope = scope({});
    expect(canDeleteTicket(doScope, ticket({ createdBy: "user-1" }))).toBe(true);
    expect(canDeleteTicket(doScope, ticket({ createdBy: "other" }))).toBe(false);
    expect(canDeleteTicket(doScope, ticket({ createdBy: "other", assignedTo: "user-1" }))).toBe(
      false,
    );
  });

  it("allows a team lead to delete tickets inside their team", () => {
    const leadScope = scope({ role: "team_lead", ledTeamIds: ["team-a"] });
    expect(
      canDeleteTicket(leadScope, ticket({ createdBy: "other", assignedTeamId: "team-a" })),
    ).toBe(true);
  });
});
