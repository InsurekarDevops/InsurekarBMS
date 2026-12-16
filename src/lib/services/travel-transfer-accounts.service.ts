import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { deals, receivables, travelTransfers } from "@/db/schema";

export type TravelPaymentDestination = "company" | "insurance_company";

/**
 * A travel deal counts as "paid directly to insurance company" only when every
 * recorded transfer went directly to the insurer. Any transfer paid to the
 * company keeps the deal's receivable in Accounts.
 */
export function effectiveDealPaymentDestination(
  destinations: Iterable<string>,
): TravelPaymentDestination {
  const valid: string[] = [];
  for (const destination of destinations) {
    if (destination === "company" || destination === "insurance_company") {
      valid.push(destination);
    }
  }
  if (valid.length === 0) return "company";
  return valid.every((d) => d === "insurance_company")
    ? "insurance_company"
    : "company";
}

export function isTransferLinkedToAccounts(destination: string): boolean {
  return destination !== "insurance_company";
}

/**
 * Keeps the deal payment destination and the Accounts receivable exclusion in
 * step with the per-transfer travel destinations. Company-destination
 * transfers link the deal to Accounts; all-direct-to-insurer transfers are
 * excluded from receivables. A deal without any transfers keeps the existing
 * deal-level destination.
 */
export async function syncTravelTransferAccounts(dealId: string): Promise<void> {
  const rows = await db
    .select({ paymentDestination: travelTransfers.paymentDestination })
    .from(travelTransfers)
    .where(
      and(eq(travelTransfers.dealId, dealId), isNull(travelTransfers.deletedAt)),
    );
  if (rows.length === 0) return;

  const destination = effectiveDealPaymentDestination(
    rows.map((row) => row.paymentDestination),
  );
  await db
    .update(deals)
    .set({ paymentDestination: destination, updatedAt: new Date() })
    .where(eq(deals.id, dealId));
  await db
    .update(receivables)
    .set({ excludedFromReceivable: destination === "insurance_company" })
    .where(eq(receivables.dealId, dealId));
}
