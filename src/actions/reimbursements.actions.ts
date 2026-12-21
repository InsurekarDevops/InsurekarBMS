"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { expenseCategories, expenses, profiles, reimbursements } from "@/db/schema";
import { assertAdmin, assertManagementOrAdmin, requireSession } from "@/lib/rbac";
import { todayInKarachi } from "@/lib/notifications";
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
    const paidAt = new Date();

    await db.transaction(async (tx) => {
      const claim = await tx.query.reimbursements.findFirst({
        where: eq(reimbursements.id, parsed.id),
        columns: { id: true, status: true },
      });
      if (!claim) throw new Error("Not found: Reimbursement does not exist.");
      if (claim.status !== "approved") {
        throw new Error("Validation: Only approved claims can be paid.");
      }

      // Conditional transition prevents a concurrent second payer from posting
      // the same claim twice; the unique reimbursement link on expenses is the
      // database-level backstop.
      const [paid] = await tx
        .update(reimbursements)
        .set({
          status: "paid",
          paidAt,
          paidBy: session.profileId,
          paymentMethod: parsed.paymentMethod || null,
          paymentReference: parsed.paymentReference || null,
          updatedAt: paidAt,
        })
        .where(and(eq(reimbursements.id, parsed.id), eq(reimbursements.status, "approved")))
        .returning();
      if (!paid) {
        throw new Error("Validation: Only approved claims can be paid.");
      }

      // Post the paid claim to the expense ledger once. The database trigger
      // tg_expense_to_payable creates/updates the matching paid payable from
      // the payment_date, so there is no second manual payable insert here.
      const existing = await tx.query.expenses.findFirst({
        where: eq(expenses.reimbursementId, paid.id),
        columns: { id: true },
      });
      if (existing) return;

      const employee = await tx.query.profiles.findFirst({
        where: eq(profiles.id, paid.employeeId),
        columns: { fullName: true, email: true },
      });
      let categoryId = paid.categoryId;
      if (!categoryId) {
        const fallback = await tx.query.expenseCategories.findFirst({
          where: eq(expenseCategories.slug, "reimbursement"),
          columns: { id: true },
        });
        categoryId = fallback?.id ?? null;
      }

      await tx.insert(expenses).values({
        expenseCode: `EXP-${paid.requestCode}`,
        reimbursementId: paid.id,
        categoryId,
        amount: new Decimal(paid.amount).toFixed(2),
        taxAmount: "0.00",
        vendor: employee?.fullName ?? employee?.email ?? "Employee",
        paymentMethod: paid.paymentMethod ?? null,
        paymentDate: todayInKarachi(paidAt),
        expenseDate: paid.expenseDate,
        attachmentUrl: paid.attachmentUrl ?? null,
        approvalStatus: "paid",
        approvedBy: paid.reviewedBy ?? session.profileId,
        createdBy: paid.createdBy ?? session.profileId,
        remarks: `Reimbursement ${paid.requestCode}: ${paid.description}${
          paid.remarks ? `\nRemarks: ${paid.remarks}` : ""
        }`,
      });
    });

    revalidatePath("/operations/reimbursements");
    revalidatePath("/operations");
    revalidatePath("/accounts/expenses");
    revalidatePath("/accounts/payables");
    revalidatePath("/accounts");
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
