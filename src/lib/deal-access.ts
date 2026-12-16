import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { deals } from "@/db/schema";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { getServerVisibilityScope, type ServerVisibilityScope } from "@/lib/rbac";

/**
 * Confirms the signed-in user can see this deal, and returns their scope.
 *
 * Server Actions and Route Handlers that accept a deal id from the browser must
 * call this before touching the deal's children (travel rows, policies,
 * instalments, …). A session check alone is not enough: it proves *someone* is
 * signed in, not that the caller owns or supervises this deal.
 */
export async function assertDealAccess(dealId: string): Promise<ServerVisibilityScope> {
  const scope = await getServerVisibilityScope();
  const deal = await db.query.deals.findFirst({
    where: and(eq(deals.id, dealId), buildDealScopeWhere(scope)),
    columns: { id: true },
  });
  if (!deal) {
    throw new Error("Forbidden: Deal not found or access denied.");
  }
  return scope;
}
