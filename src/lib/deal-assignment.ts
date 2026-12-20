import { z } from "zod";

export type DealCreatorRole = "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";

export const DealCreatorRoleSchema = z.enum([
  "admin",
  "management",
  "team_lead",
  "do",
  "operation",
  "accounts",
]);

export interface DealProducerDecision {
  /** DO the deal's production belongs to (`null` = unassigned). */
  assignedDoId: string | null;
  /**
   * True when the caller chose someone else and the Server Action must confirm
   * that person is inside a team the caller leads.
   */
  validateTeam: boolean;
}

/**
 * Who owns a deal at creation time.
 *
 * - A **DO** is always the producer of their own deal; a posted `assignedDoId`
 *   is ignored so a crafted request cannot credit (or debit) someone else.
 * - A **Team Lead** works deals too: with nobody chosen the deal is their own
 *   production (`assignedTo || user.id`, the same rule as the old app) instead
 *   of silently landing unassigned. Naming a DO is allowed but must be verified
 *   against the teams they lead.
 * - **Admin/Management** may leave it unassigned for a Team Lead to pick up
 *   later, or assign it directly.
 */
export function resolveDealProducer(params: {
  role: DealCreatorRole;
  profileId: string;
  requestedDoId?: string | null;
}): DealProducerDecision {
  if (params.role === "do" || params.role === "operation" || params.role === "accounts") {
    return { assignedDoId: params.profileId, validateTeam: false };
  }

  if (params.role === "team_lead") {
    if (!params.requestedDoId || params.requestedDoId === params.profileId) {
      return { assignedDoId: params.profileId, validateTeam: false };
    }
    return { assignedDoId: params.requestedDoId, validateTeam: true };
  }

  // Every creator gets themselves by default; Admin/Management may still hand
  // the deal to another producer explicitly.
  return { assignedDoId: params.requestedDoId || params.profileId, validateTeam: false };
}
