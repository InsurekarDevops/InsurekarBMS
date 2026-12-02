import { describe, expect, it } from "vitest";
import { assertUserDeletable } from "./user-lifecycle.service";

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
