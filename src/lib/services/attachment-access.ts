import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { deals, employeeExpenses, profiles, tickets, underwritingRequests } from "@/db/schema";
import type { ServerVisibilityScope } from "@/lib/rbac";
import { canViewTicket } from "@/lib/service-desk";
import { isValidR2Key } from "@/lib/services/r2-storage.service";

/**
 * Storage folder authorization shared by the upload, download and preview
 * routes. Keeping it in one place means a new route cannot invent its own
 * (weaker) rule, and read/write checks can never drift apart.
 *
 * Keys are always `<folder>/<entityId>/<timestamp>-<rand>-<name>`, so the folder
 * and the owning record are both recoverable from the key itself.
 */

export type AttachmentFolder =
  "deals" | "tickets" | "underwriting" | "employees" | "expenses" | "refunds" | "general";

function scopedTeamIds(scope: ServerVisibilityScope): string[] {
  if (scope.ledTeamIds.length > 0) return scope.ledTeamIds;
  return scope.teamId ? [scope.teamId] : [];
}

export function parseAttachmentKey(key: string): { folder: string; entityId: string } | null {
  if (!isValidR2Key(key)) return null;
  const [folder, entityId] = key.split("/");
  if (!folder || !entityId) return null;
  return { folder, entityId };
}

/**
 * Legacy Lovable rows may still hold a full Supabase storage URL instead of an
 * R2 key. We only ever fetch that one configured origin — never an arbitrary
 * URL supplied by the caller (that was an SSRF hole).
 */
export function isLegacyStorageUrl(value: string): boolean {
  const configured = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!configured) return false;
  try {
    const target = new URL(value);
    if (target.protocol !== "http:" && target.protocol !== "https:") return false;
    return target.origin === new URL(configured).origin;
  } catch {
    return false;
  }
}

async function assertEmployeeAccess(scope: ServerVisibilityScope, profileId: string) {
  if (scope.all || profileId === scope.profileId) return;
  const target = await db.query.profiles.findFirst({
    where: eq(profiles.id, profileId),
    columns: { teamId: true },
  });
  if (!target) throw new Error("Not found: Employee does not exist.");
  if (
    scope.role === "team_lead" &&
    target.teamId !== null &&
    scopedTeamIds(scope).includes(target.teamId)
  ) {
    return;
  }
  throw new Error("Forbidden: Access denied to this employee's documents.");
}

/**
 * Throws unless the session may read or attach files under this folder/entity.
 * `deals` is the only folder with a slightly different upload flow; for uploads
 * the caller may skip this and run its own deal lookup, but the rule is the same.
 */
export async function assertFolderAccess(
  scope: ServerVisibilityScope,
  folder: string,
  entityId: string,
): Promise<void> {
  switch (folder) {
    case "deals": {
      const deal = await db.query.deals.findFirst({
        where: and(eq(deals.id, entityId), buildDealScopeWhere(scope)),
        columns: { id: true },
      });
      if (!deal) throw new Error("Forbidden: Access denied to this deal's documents.");
      return;
    }

    case "tickets": {
      const ticket = await db.query.tickets.findFirst({
        where: and(eq(tickets.id, entityId), isNull(tickets.deletedAt)),
        columns: { createdBy: true, assignedTo: true, assignedTeamId: true },
      });
      if (!ticket) throw new Error("Not found: Ticket not found.");
      if (!canViewTicket(scope, ticket)) {
        throw new Error("Forbidden: Access denied to this ticket's attachments.");
      }
      return;
    }

    case "underwriting": {
      const request = await db.query.underwritingRequests.findFirst({
        where: and(eq(underwritingRequests.id, entityId), isNull(underwritingRequests.deletedAt)),
        columns: { agentId: true, teamId: true },
      });
      if (!request) throw new Error("Not found: Underwriting request not found.");
      const visible =
        scope.all ||
        request.agentId === scope.profileId ||
        (scope.role === "team_lead" &&
          request.teamId !== null &&
          scopedTeamIds(scope).includes(request.teamId));
      if (!visible) {
        throw new Error("Forbidden: Access denied to this underwriting request.");
      }
      return;
    }

    case "employees": {
      // Employee documents are persisted by Admin/Management only
      // (recordEmployeeDocumentAction), so only they — or the employee
      // themselves — may write into this folder. Team Leads get no orphan
      // uploads they cannot save.
      if (!scope.all && entityId !== scope.profileId) {
        throw new Error("Forbidden: Access denied to this employee's documents.");
      }
      return;
    }

    case "expenses": {
      const expense = await db.query.employeeExpenses.findFirst({
        where: eq(employeeExpenses.id, entityId),
        columns: { profileId: true },
      });
      if (!expense) throw new Error("Not found: Expense not found.");
      await assertEmployeeAccess(scope, expense.profileId);
      return;
    }

    case "refunds":
    case "general": {
      // Company-wide files (refund proofs, logos, imports) are not tied to an
      // employee or team, so only Admin/Management may touch them.
      if (!scope.all) {
        throw new Error("Forbidden: Access denied to this file.");
      }
      return;
    }

    default:
      throw new Error("Validation: Unknown storage folder.");
  }
}
