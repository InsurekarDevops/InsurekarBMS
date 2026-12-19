import Decimal from "decimal.js";
import {
  matchesProductionScope,
  type AttributableDeal,
  type ProductionScope,
} from "./production-attribution.service";

export { achievementPercent } from "@/lib/format";

export interface AchievementDeal extends AttributableDeal {
  grossPremium: string | number | null;
  isWon: boolean;
}

export type TargetRole = "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";

/**
 * Resolves the production scopes that make up a single user's target.
 *
 * Bug #1 invariant: `assigned_do_id` (direct producer) is never treated as
 * `team_lead_id` (supervisor). A DO is measured on their own production only.
 * A Team Lead is measured on their team's total business (which already
 * includes their personal production) plus a personal fallback, deduplicated
 * because we sum matching deals rather than matching scopes.
 */
export function buildUserProductionScopes(
  role: TargetRole,
  userId: string,
  ledTeamIds: string[] = [],
): ProductionScope[] {
  if (role === "admin" || role === "management") {
    return [{ type: "all" }];
  }

  if (role === "team_lead") {
    const uniqueTeamIds = Array.from(new Set(ledTeamIds.filter(Boolean)));
    if (uniqueTeamIds.length === 0) {
      return [{ type: "team_lead_personal", teamLeadId: userId }];
    }
    return [
      ...uniqueTeamIds.map<ProductionScope>((teamId) => ({
        type: "team_aggregate_total",
        teamId,
      })),
      { type: "team_lead_personal", teamLeadId: userId },
    ];
  }

  return [{ type: "do_personal", doId: userId }];
}

export interface AchievementResult {
  /** Decimal.js-safe gross premium string (2dp), ready for numeric(14,2). */
  amount: string;
  dealCount: number;
}

/** Sums won business matching any of the supplied scopes, using Decimal.js. */
export function computeAchievement(
  deals: AchievementDeal[],
  scopes: ProductionScope[],
): AchievementResult {
  let total = new Decimal(0);
  let dealCount = 0;

  for (const deal of deals) {
    if (!deal.isWon) continue;
    if (!scopes.some((scope) => matchesProductionScope(deal, scope))) continue;
    total = total.plus(new Decimal(deal.grossPremium ?? 0));
    dealCount += 1;
  }

  return { amount: total.toFixed(2), dealCount };
}
