import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  profile: null as null | {
    id: string;
    clerkUserId: string;
    email: string;
    fullName: string;
    teamId: string | null;
    isLocked: boolean;
    roles: { role: string }[];
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: <T>(fn: T) => fn }));
vi.mock("@clerk/nextjs/server", () => ({
  auth: mocks.auth,
  currentUser: vi.fn(),
}));
vi.mock("@/db", () => ({
  db: {
    query: {
      profiles: { findFirst: async () => mocks.profile },
      teams: { findMany: async () => [] },
    },
  },
  withDbRetry: async <T>(fn: () => Promise<T>) => fn(),
}));

import {
  getServerVisibilityScope,
  getServerVisibilityScopeForAccountsSections,
} from "./rbac";

function signInAs(role: string) {
  mocks.auth.mockResolvedValue({ userId: "clerk-1" });
  mocks.profile = {
    id: "profile-1",
    clerkUserId: "clerk-1",
    email: "user@insurekar.test",
    fullName: "Test User",
    teamId: "team-1",
    isLocked: false,
    roles: [{ role }],
  };
}

describe("visibility scope", () => {
  beforeEach(() => {
    mocks.auth.mockReset();
    signInAs("accounts");
  });

  it("keeps the default scope non-global for accounts outside HRMS/Accounts/Dashboard", async () => {
    const scope = await getServerVisibilityScope();
    expect(scope.role).toBe("accounts");
    expect(scope.all).toBe(false);
  });

  it("widens accounts to all users in HRMS, Accounts and Dashboard", async () => {
    const scope = await getServerVisibilityScopeForAccountsSections();
    expect(scope.role).toBe("accounts");
    expect(scope.all).toBe(true);
  });

  it("does not widen a team lead through the accounts helper", async () => {
    signInAs("team_lead");
    const scope = await getServerVisibilityScopeForAccountsSections();
    expect(scope.role).toBe("team_lead");
    expect(scope.all).toBe(false);
  });
});
