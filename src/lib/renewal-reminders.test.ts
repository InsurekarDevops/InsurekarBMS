import { describe, expect, it } from "vitest";
import {
  bucketForReminder,
  canDeleteReminder,
  canModifyReminder,
  canViewReminder,
  reminderStatusLabel,
  type ReminderScopeLike,
} from "./renewal-reminders";

const DO_A = "11111111-1111-1111-1111-111111111111";
const DO_B = "22222222-2222-2222-2222-222222222222";
const TL = "33333333-3333-3333-3333-333333333333";
const ADMIN = "44444444-4444-4444-4444-444444444444";
const TEAM_1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const TEAM_2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

const doScope: ReminderScopeLike = {
  all: false,
  role: "do",
  profileId: DO_A,
  ledTeamIds: [],
};

const tlScope: ReminderScopeLike = {
  all: false,
  role: "team_lead",
  profileId: TL,
  ledTeamIds: [TEAM_1],
};

const adminScope: ReminderScopeLike = {
  all: true,
  role: "admin",
  profileId: ADMIN,
  ledTeamIds: [],
};

const ownPending = { createdBy: DO_A, teamId: TEAM_1, status: "pending" };
const teammatePending = { createdBy: DO_B, teamId: TEAM_1, status: "pending" };
const otherTeamPending = { createdBy: DO_B, teamId: TEAM_2, status: "pending" };
const ownDone = { createdBy: DO_A, teamId: TEAM_1, status: "done" };

describe("reminder visibility scope", () => {
  it("lets a DO see only their own reminders", () => {
    expect(canViewReminder(doScope, ownPending)).toBe(true);
    expect(canViewReminder(doScope, teammatePending)).toBe(false);
    expect(canViewReminder(doScope, otherTeamPending)).toBe(false);
  });

  it("lets a Team Lead see their own plus led-team reminders", () => {
    expect(canViewReminder(tlScope, { createdBy: TL, teamId: TEAM_1 })).toBe(true);
    expect(canViewReminder(tlScope, teammatePending)).toBe(true);
    expect(canViewReminder(tlScope, otherTeamPending)).toBe(false);
  });

  it("shows everything to Management/Admin", () => {
    expect(canViewReminder(adminScope, ownPending)).toBe(true);
    expect(canViewReminder(adminScope, otherTeamPending)).toBe(true);
  });
});

describe("reminder mutation rules", () => {
  it("lets a DO modify only their own rows", () => {
    expect(canModifyReminder(doScope, ownPending)).toBe(true);
    expect(canModifyReminder(doScope, teammatePending)).toBe(false);
  });

  it("does not let a Team Lead edit a team member's reminder", () => {
    expect(canModifyReminder(tlScope, teammatePending)).toBe(false);
    expect(canModifyReminder(tlScope, { createdBy: TL })).toBe(true);
  });

  it("lets Management/Admin modify any reminder", () => {
    expect(canModifyReminder(adminScope, otherTeamPending)).toBe(true);
  });
});

describe("reminder delete rules", () => {
  it("allows a DO to delete only their own pending reminder", () => {
    expect(canDeleteReminder(doScope, ownPending)).toBe(true);
    expect(canDeleteReminder(doScope, ownDone)).toBe(false);
    expect(canDeleteReminder(doScope, teammatePending)).toBe(false);
  });

  it("allows Admin/Management to delete any reminder", () => {
    expect(canDeleteReminder(adminScope, ownDone)).toBe(true);
    expect(canDeleteReminder(adminScope, otherTeamPending)).toBe(true);
  });
});

describe("reminder buckets", () => {
  const today = "2026-12-13";

  it("buckets by business date", () => {
    expect(bucketForReminder("pending", "2026-12-12", today)).toBe("overdue");
    expect(bucketForReminder("pending", "2026-12-13", today)).toBe("today");
    expect(bucketForReminder("pending", "2026-12-20", today)).toBe("upcoming");
    expect(bucketForReminder("done", "2026-12-01", today)).toBe("done");
  });

  it("labels the status chip", () => {
    expect(reminderStatusLabel("pending", "2026-12-12", today)).toBe("Overdue");
    expect(reminderStatusLabel("pending", "2026-12-13", today)).toBe("Due Today");
    expect(reminderStatusLabel("pending", "2026-12-20", today)).toBe("Upcoming");
    expect(reminderStatusLabel("done", "2026-12-20", today)).toBe("Done");
  });
});
