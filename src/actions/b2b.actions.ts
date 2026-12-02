"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import Decimal from "decimal.js";
import { db } from "@/db";
import { deals } from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const UpdateB2BCommissionSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
  taxDeduct: z.boolean(),
  taxRate: z.number().min(0).max(100),
  transferStatus: z.enum(["pending", "transferred"]),
  transferDate: z.string().nullable(),
});

/**
 * Updates B2B commission tax deduction and transfer status.
 * 
 * Access: Admin & Management only
 * Calculates: Tax Amount = Gross × (Rate / 100)
 * Calculates: Net Amount = Gross - Tax Amount
 * 
 * Side Effects:
 * - Tax deduction creates Tax Payable record (future implementation)
 * - Net amount creates B2B Commission Payable (future implementation)
 */
export async function updateB2BCommissionAction(
  input: z.infer<typeof UpdateB2BCommissionSchema>
) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = UpdateB2BCommissionSchema.parse(input);

    // Fetch current deal to calculate tax
    const deal = await db.query.deals.findFirst({
      where: eq(deals.id, parsed.dealId),
      columns: {
        id: true,
        b2bCommission: true,
      },
    });

    if (!deal) {
      throw new Error("Validation: Deal not found");
    }

    const grossCommission = new Decimal(deal.b2bCommission || "0");
    const taxAmount = parsed.taxDeduct
      ? grossCommission.times(parsed.taxRate).div(100)
      : new Decimal(0);
    const netAmount = grossCommission.minus(taxAmount);

    const [updated] = await db
      .update(deals)
      .set({
        b2bTaxDeduct: parsed.taxDeduct,
        b2bTaxRate: parsed.taxDeduct ? String(parsed.taxRate) : "0",
        b2bTaxAmount: taxAmount.toFixed(2),
        b2bNetAmount: netAmount.toFixed(2),
        b2bTransferStatus: parsed.transferStatus,
        b2bTransferDate: parsed.transferDate,
        updatedAt: new Date(),
      })
      .where(eq(deals.id, parsed.dealId))
      .returning();

    revalidatePath("/accounts/b2b");
    return updated;
  });
}
