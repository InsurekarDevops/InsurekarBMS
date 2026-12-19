import { describe, expect, it } from "vitest";
import { resolveDealProducer } from "./deal-assignment";

describe("deal producer at creation", () => {
  it("always credits a DO's own deal to the DO, ignoring a posted producer", () => {
    expect(
      resolveDealProducer({
        role: "do",
        profileId: "do-self",
        requestedDoId: "someone-else",
      }),
    ).toEqual({ assignedDoId: "do-self", validateTeam: false });
  });

  it("gives a Team Lead their own deal when no DO is chosen", () => {
    expect(resolveDealProducer({ role: "team_lead", profileId: "tl-self" })).toEqual({
      assignedDoId: "tl-self",
      validateTeam: false,
    });
    expect(
      resolveDealProducer({ role: "team_lead", profileId: "tl-self", requestedDoId: null }),
    ).toEqual({ assignedDoId: "tl-self", validateTeam: false });
  });

  it("keeps a Team Lead's own deal on themselves when they pick themselves", () => {
    expect(
      resolveDealProducer({ role: "team_lead", profileId: "tl-self", requestedDoId: "tl-self" }),
    ).toEqual({ assignedDoId: "tl-self", validateTeam: false });
  });

  it("requires a team check when a Team Lead names another DO", () => {
    expect(
      resolveDealProducer({ role: "team_lead", profileId: "tl-self", requestedDoId: "do-1" }),
    ).toEqual({ assignedDoId: "do-1", validateTeam: true });
  });

  it("defaults Admin/Management to themselves but lets them pick another DO", () => {
    expect(resolveDealProducer({ role: "admin", profileId: "admin-1" })).toEqual({
      assignedDoId: "admin-1",
      validateTeam: false,
    });
    expect(
      resolveDealProducer({
        role: "management",
        profileId: "mgr-1",
        requestedDoId: "do-2",
      }),
    ).toEqual({ assignedDoId: "do-2", validateTeam: false });
  });
});
