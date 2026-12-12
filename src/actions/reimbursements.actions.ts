"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { reimbursements } from "@/db/schema";
import { assertAdmin, assertManagementOrAdmin, requireSession } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const AmountSchema = z
  .string()
  .trim()
  .refine((value) => {
    try {
      const amount = new Decimal(value);
      return amount.gt(0) && amount.decimalPlaces() <= 2;
    } catch {
      return false;
    }
  }, "Validation: Enter an amount greater than zero with up to 2 decimals");

const CreateReimbursementSchema = z.object({
  categoryId: z.string().uuid("Validation: Invalid category").optional(),
  description: z.string().trim().min(5, "Validation: Description is required").max(500),
  amount: AmountSchema,
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid expense date"),
  attachmentUrl: z
    .string()
    .trim()
    .max(500)
    .refine((value) => value.startsWith("reimbursements/"), "Validation: Invalid attachment")
    .optional(),
  remarks: z.string().trim().max(500).optional(),
});

/** Submit a reimbursement claim for the signed-in user (any role). */
export async function createReimbursementAction(
  input: z.input<typeof CreateReimbursementSchema>,
) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = CreateReimbursementSchema.parse(input);
    const amount = new Decimal(parsed.amount);

    const [created] = await db
      .insert(reimbursements)
      .values({
        requestCode: "",
        employeeId: session.profileId,
        createdBy: session.profileId,
        categoryId: parsed.categoryId || null,
        description: parsed.description,
        amount: amount.toFixed(2),
        expenseDate: parsed.expenseDate,
        attachmentUrl: parsed.attachmentUrl || null,
        remarks: parsed.remarks || null,
        status: "submitted",
        submittedAt: new Date(),
      })
      .returning({ id: reimbursements.id, requestCode: reimbursements.requestCode });

    revalidatePath("/operations/reimbursements");
    revalidatePath("/operations");
    return created;
  });
}

const ReviewReimbursementSchema = z.object({
  id: z.string().uuid("Validation: Invalid reimbursement"),
  decision: z.enum(["approved", "rejected"]),
  rejectionReason: z.string().trim().max(500).optional(),
});

/** Approve or reject a submitted claim (Admin/Management). */
export async function reviewReimbursementAction(
  input: z.input<typeof ReviewReimbursementSchema>,
) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = ReviewReimbursementSchema.parse(input);

    if (parsed.decision === "rejected" && !parsed.rejectionReason) {
      throw new Error("Validation: A rejection reason is required.");
    }

    const claim = await db.query.reimbursements.findFirst({
      where: eq(reimbursements.id, parsed.id),
      columns: { id: true, status: true },
    });
    if (!claim) throw new Error("Not found: Reimbursement does not exist.");
    if (claim.status !== "submitted" && claim.status !== "under_review") {
      throw new Error(`Validation: This claim is already ${claim.status}.`);
    }

    await db
      .update(reimbursements)
      .set({
        status: parsed.decision,
        reviewedBy: session.profileId,
        reviewedAt: new Date(),
        rejectionReason:
          parsed.decision === "rejected" ? (parsed.rejectionReason ?? null) : null,
        updatedAt: new Date(),
      })
      .where(eq(reimbursements.id, parsed.id));

    revalidatePath("/operations/reimbursements");
    revalidatePath("/operations");
    return { status: parsed.decision };
  });
}

const PayReimbursementSchema = z.object({
  id: z.string().uuid("Validation: Invalid reimbursement"),
  paymentMethod: z.string().trim().max(60).optional(),
  paymentReference: z.string().trim().max(120).optional(),
});

/** Mark an approved claim paid (Admin/Management). */
export async function markReimbursementPaidAction(
  input: z.input<typeof PayReimbursementSchema>,
) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = PayReimbursementSchema.parse(input);

    const claim = await db.query.reimbursements.findFirst({
      where: eq(reimbursements.id, parsed.id),
      columns: { id: true, status: true },
    });
    if (!claim) throw new Error("Not found: Reimbursement does not exist.");
    if (claim.status !== "approved") {
      throw new Error("Validation: Only approved claims can be paid.");
    }

    await db
      .update(reimbursements)
      .set({
        status: "paid",
        paidAt: new Date(),
        paidBy: session.profileId,
        paymentMethod: parsed.paymentMethod || null,
        paymentReference: parsed.paymentReference || null,
        updatedAt: new Date(),
      })
      .where(eq(reimbursements.id, parsed.id));

    revalidatePath("/operations/reimbursements");
    revalidatePath("/operations");
    return { status: "paid" as const };
  });
}

/** Delete a claim (Admin only, mirroring the database policy). */
export async function deleteReimbursementAction(input: { id: string }) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const id = z.string().uuid("Validation: Invalid reimbursement").parse(input.id);

    const claim = await db.query.reimbursements.findFirst({
      where: eq(reimbursements.id, id),
      columns: { id: true, status: true },
    });
    if (!claim) throw new Error("Not found: Reimbursement does not exist.");
    if (claim.status === "paid") {
      throw new Error("Validation: Paid claims cannot be deleted.");
    }

    await db.delete(reimbursements).where(eq(reimbursements.id, id));

    revalidatePath("/operations/reimbursements");
    revalidatePath("/operations");
    return { deleted: true };
  });
}
