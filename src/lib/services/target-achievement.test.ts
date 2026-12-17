import { describe, expect, it } from "vitest";
import {
  achievementPercent,
  buildUserProductionScopes,
  computeAchievement,
  type AchievementDeal,
} from "./target-achievement.service";

const TL_ID = "tl-001";
const DO_1_ID = "do-001";
const DO_2_ID = "do-002";
const TEAM_A = "team-alpha";
const TEAM_B = "team-beta";

function deal(
  id: string,
  assignedDoId: string,
  teamLeadId: string | null,
  teamId: string | null,
  grossPremium: string,
  isWon = true,
): AchievementDeal & { id: string } {
  return {
    id,
    assignedDoId,
    teamLeadId,
    teamId,
    grossPremium,
    isWon,
  };
}

const sampleDeals = [
  // DO-1 won under TL-1 in Team Alpha
  deal("d1", DO_1_ID, TL_ID, TEAM_A, "15000.55"),
  // DO-2 won under TL-1 in Team Alpha
  deal("d2", DO_2_ID, TL_ID, TEAM_A, "9000.45"),
  // TL-1 personal sale inside Team Alpha (must not double count)
  deal("d3", TL_ID, TL_ID, TEAM_A, "5000.00"),
  // DO-1 lost deal (must be excluded from achievement)
  deal("d4", DO_1_ID, TL_ID, TEAM_A, "7777.00", false),
  // DO under another Team Lead in Team Beta
  deal("d5", DO_2_ID, "tl-002", TEAM_B, "4000.00"),
];

describe("Monthly target achievement attribution", () => {
  it("counts only a DO's own won business (Bug #1: DO is not confuted with Team Lead)", () => {
    const result = computeAchievement(sampleDeals, buildUserProductionScopes("do", DO_1_ID));
    expect(result.amount).toBe("15000.55");
    expect(result.dealCount).toBe(1);
  });

  it("rolls a Team Lead's team + personal sales without double counting", () => {
    const result = computeAchievement(
      sampleDeals,
      buildUserProductionScopes("team_lead", TL_ID, [TEAM_A]),
    );
    // d1 (15000.55) + d2 (9000.45) + d3 (5000), excluding d4 (lost) and d5 (other team)
    expect(result.amount).toBe("29001.00");
    expect(result.dealCount).toBe(3);
  });

  it("falls back to a Team Lead's personal production when no team is led", () => {
    const result = computeAchievement(sampleDeals, buildUserProductionScopes("team_lead", TL_ID));
    expect(result.amount).toBe("5000.00");
    expect(result.dealCount).toBe(1);
  });

  it("rolls every branch a multi-branch Team Lead supervises without double counting personal deals", () => {
    const multiBranchDeals = [
      deal("mb1", DO_1_ID, TL_ID, TEAM_A, "1000.00"),
      deal("mb2", DO_2_ID, TL_ID, TEAM_B, "2000.00"),
      deal("mb3", TL_ID, TL_ID, TEAM_A, "500.00"),
      deal("mb4", DO_2_ID, "tl-002", TEAM_B, "250.00"),
    ];
    const result = computeAchievement(
      multiBranchDeals,
      buildUserProductionScopes("team_lead", TL_ID, [TEAM_A, TEAM_B]),
    );
    expect(result.amount).toBe("3750.00");
    expect(result.dealCount).toBe(4);
  });

  it("computes achievement percentage with Decimal.js and safe zero handling", () => {
    expect(achievementPercent("15000.55", "30000")).toBe(50);
    expect(achievementPercent("0", "50000")).toBe(0);
    expect(achievementPercent("25000", "0")).toBe(0);
    expect(achievementPercent("100000", "100000")).toBe(100);
  });
});
