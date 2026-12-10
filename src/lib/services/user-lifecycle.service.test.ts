import { describe, expect, it } from "vitest";
import {
  assertUserDeletable,
  assertUserLockChangeAllowed,
  assertUserRoleChangeAllowed,
} from "./user-lifecycle.service";

const ACTOR = "11111111-1111-4111-8111-111111111111";
const TARGET = "22222222-2222-4222-8222-222222222222";

describe("assertUserDeletable", () => {
  it("blocks an admin from deleting their own account", () => {
    expect(() =>
      assertUserDeletable({
        actorProfileId: ACTOR,
        targetProfileId: ACTOR,
        targetIsAdmin: true,
        adminCount: 5,
      }),
    ).toThrow(/own account/i);
  });

  it("blocks removing the last remaining admin", () => {
    expect(() =>
      assertUserDeletable({
        actorProfileId: ACTOR,
        targetProfileId: TARGET,
        targetIsAdmin: true,
        adminCount: 1,
      }),
    ).toThrow(/last remaining admin/i);
  });

  it("allows deleting an admin when another admin remains", () => {
    expect(() =>
      assertUserDeletable({
        actorProfileId: ACTOR,
        targetProfileId: TARGET,
        targetIsAdmin: true,
        adminCount: 2,
      }),
    ).not.toThrow();
  });

  it("allows deleting a non-admin user", () => {
    expect(() =>
      assertUserDeletable({
        actorProfileId: ACTOR,
        targetProfileId: TARGET,
        targetIsAdmin: false,
        adminCount: 1,
      }),
    ).not.toThrow();
  });
});

describe("assertUserRoleChangeAllowed", () => {
  const base = {
    actorProfileId: ACTOR,
    targetProfileId: TARGET,
    targetIsAdmin: false,
    nextRole: "do" as const,
    activeAdminCount: 3,
  };

  it("blocks changing your own role", () => {
    expect(() =>
      assertUserRoleChangeAllowed({ ...base, targetProfileId: ACTOR, targetIsAdmin: true }),
    ).toThrow(/own role/i);
  });

  it("blocks demoting the last active admin", () => {
    expect(() =>
      assertUserRoleChangeAllowed({
        ...base,
        targetIsAdmin: true,
        nextRole: "do",
        activeAdminCount: 1,
      }),
    ).toThrow(/last active admin/i);
  });

  it("allows demoting an admin when another active admin remains", () => {
    expect(() =>
      assertUserRoleChangeAllowed({
        ...base,
        targetIsAdmin: true,
        nextRole: "management",
        activeAdminCount: 2,
      }),
    ).not.toThrow();
  });

  it("allows changing a non-admin role", () => {
    expect(() => assertUserRoleChangeAllowed(base)).not.toThrow();
  });
});

describe("assertUserLockChangeAllowed", () => {
  const base = {
    actorProfileId: ACTOR,
    targetProfileId: TARGET,
    targetIsAdmin: false,
    nextLocked: true,
    activeAdminCount: 3,
  };

  it("blocks locking your own account", () => {
    expect(() => assertUserLockChangeAllowed({ ...base, targetProfileId: ACTOR })).toThrow(
      /lock your own account/i,
    );
  });

  it("blocks locking the last active admin", () => {
    expect(() =>
      assertUserLockChangeAllowed({
        ...base,
        targetIsAdmin: true,
        activeAdminCount: 1,
      }),
    ).toThrow(/last active admin/i);
  });

  it("allows unlocking", () => {
    expect(() => assertUserLockChangeAllowed({ ...base, nextLocked: false })).not.toThrow();
  });
});
