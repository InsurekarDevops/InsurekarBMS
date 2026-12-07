import "server-only";
import { db } from "@/db";
import { sql } from "drizzle-orm";

/**
 * Normalizes policy numbers: removes non-alphanumeric, converts to uppercase.
 * Example: "ABC-123" → "ABC123"
 */
export function normalizePolicyNumber(policyNumber: string): string {
  return policyNumber.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/**
 * Checks for duplicate policy numbers across deals and bulk policies.
 * Returns conflict details if found, null otherwise.
 */
export async function checkDealPolicyConflict(
  policyNumber: string,
  excludeDealId?: string
): Promise<{
  source: string;
  dealNumber: string;
  clientName: string;
} | null> {
  const result = await db.execute<{
    source: string;
    deal_number: string;
    client_name: string;
  }>(
    sql`SELECT * FROM deal_policy_conflict(${policyNumber}, ${excludeDealId ?? null})`
  );

  const row = result[0];
  if (!row || (!row.source && !row.deal_number)) {
    return null;
  }

  return {
    source: row.source,
    dealNumber: row.deal_number,
    clientName: row.client_name,
  };
}

/**
 * Checks for duplicate travel policy numbers.
 * Returns reference if found, null otherwise.
 */
export async function checkTravelPolicyConflict(
  policyNumber: string,
  excludePolicyId?: string
): Promise<{ reference: string } | null> {
  const result = await db.execute<{ reference: string }>(
    sql`SELECT * FROM travel_policy_conflict(${policyNumber}, ${excludePolicyId ?? null})`
  );

  const row = result[0];
  if (!row || !row.reference) {
    return null;
  }

  return {
    reference: row.reference,
  };
}

/**
 * Validates policy numbers in a batch (for bulk policies).
 * Returns array of conflicts with their row indexes.
 */
export async function validatePolicyNumberBatch(
  policyNumbers: Array<{ index: number; policyNumber: string }>,
  excludeDealId?: string
): Promise<Array<{ index: number; error: string }>> {
  const errors: Array<{ index: number; error: string }> = [];

  // Check for local duplicates within the batch
  const seen = new Map<string, number>();
  policyNumbers.forEach(({ index, policyNumber }) => {
    const normalized = normalizePolicyNumber(policyNumber);
    if (!normalized) return;

    if (seen.has(normalized)) {
      errors.push({
        index,
        error: `Duplicate of row ${seen.get(normalized)! + 1} in this deal`,
      });
    } else {
      seen.set(normalized, index);
    }
  });

  // Check database for conflicts (only for non-duplicate entries)
  for (const { index, policyNumber } of policyNumbers) {
    if (errors.some((e) => e.index === index)) continue; // Skip local duplicates

    const conflict = await checkDealPolicyConflict(
      policyNumber,
      excludeDealId
    );
    if (conflict) {
      const where =
        conflict.source === "deal" ? "deal" : "bulk policy on deal";
      errors.push({
        index,
        error: `Already used on ${where} ${conflict.dealNumber}${conflict.clientName ? ` (${conflict.clientName})` : ""}`,
      });
    }
  }

  return errors;
}
