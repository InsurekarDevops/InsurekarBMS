"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { exGratiaPayments } from "@/db/schema";
import { assertOperationsOrAbove } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const AddExGratiaSchema = z.object({
  employeeId: z.string().uuid("Validation: Select an employee."),
  dealId: z.string().uuid().optional().nullable(),
  amount: z
    .string()
    .trim()
    .refine((v) => {
      try {
        return new Decimal(v).gt(0);
      } catch {
        return false;
      }
    }, "Validation: Amount must be greater than zero."),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Valid payment date required."),
  reason: z.string().trim().max(500).optional().nullable(),
});

export async function addExGratiaAction(input: z.infer<typeof AddExGratiaSchema>) {
  return safeActionHandler(async () => {
    const session = await assertOperationsOrAbove();
    const parsed = AddExGratiaSchema.parse(input);
    const amount = new Decimal(parsed.amount).toFixed(2);

    const [created] = await db
      .insert(exGratiaPayments)
      .values({
        employeeId: parsed.employeeId,
        dealId: parsed.dealId || null,
        amount,
        paymentDate: parsed.paymentDate,
        reason: parsed.reason || null,
        createdBy: session.profileId,
      })
      .returning({ id: exGratiaPayments.id });

    revalidatePath("/operations/ex-gratia");
    revalidatePath("/operations/reports");
    revalidatePath("/hrms/cost");
    return created;
  });
}

export async function deleteExGratiaAction(id: string) {
  return safeActionHandler(async () => {
    await assertOperationsOrAbove();
    const targetId = z.string().uuid("Validation: Invalid record ID.").parse(id);

    await db.delete(exGratiaPayments).where(eq(exGratiaPayments.id, targetId));

    revalidatePath("/operations/ex-gratia");
    revalidatePath("/operations/reports");
    revalidatePath("/hrms/cost");
    return { deleted: true };
  });
}
