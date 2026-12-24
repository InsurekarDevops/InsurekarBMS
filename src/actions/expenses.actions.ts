"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import Decimal from "decimal.js";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { assertPermission, requireSession } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

import { todayInKarachi } from "@/lib/notifications";
const EXPENSES_PATH = "/operations/expenses";

const MoneySchema = z
  .string()
  .trim()
  .min(1, "Validation: Amount is required.")
  .refine((value) => {
    try {
      return new Decimal(value).gte(0) && new Decimal(value).decimalPlaces() <= 2;
    } catch {
      return false;
    }
  }, "Validation: Amount must be a positive number with up to 2 decimals.");

const CreateExpenseSchema = z.object({
  categoryId: z.string().uuid({ message: "Validation: Category is required." }),
  subcategoryId: z.string().uuid().optional().nullable(),
  amount: MoneySchema,
  taxAmount: z.string().trim().optional(),
  vendor: z.string().trim().max(160).optional().nullable(),
  invoiceNumber: z.string().trim().max(80).optional().nullable(),
  paymentMethod: z.string().trim().max(60).optional().nullable(),
  paymentDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid payment date.")
    .optional()
    .nullable(),
  expenseDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid expense date."),
  remarks: z.string().trim().max(500).optional().nullable(),
});

function expenseCode() {
  const stamp = todayInKarachi().replace(/-/g, "");
  return `EXP-${stamp}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
}

/**
 * Company (non-payroll) expense. Employee expenses keep their own HRMS flow
 * and payroll posting; this only covers operating costs.
 */
export async function createCompanyExpenseAction(input: z.infer<typeof CreateExpenseSchema>) {
  return safeActionHandler(async () => {
    const session = await assertPermission("operations.expenses", "add");
    const parsed = CreateExpenseSchema.parse(input);

    const initialStatus =
      session.role === "admin" || session.role === "management"
        ? "approved"
        : session.role === "team_lead"
          ? "team_lead_approved"
          : "pending";

    const [created] = await db
      .insert(expenses)
      .values({
        expenseCode: expenseCode(),
        categoryId: parsed.categoryId,
        subcategoryId: parsed.subcategoryId || null,
        amount: new Decimal(parsed.amount).toFixed(2),
        taxAmount: new Decimal(parsed.taxAmount?.trim() || "0").toFixed(2),
        vendor: parsed.vendor || null,
        invoiceNumber: parsed.invoiceNumber || null,
        paymentMethod: parsed.paymentMethod || null,
        paymentDate: parsed.paymentDate || null,
        expenseDate: parsed.expenseDate,
        approvalStatus: initialStatus,
        approvedBy: initialStatus === "approved" ? session.profileId : null,
        createdBy: session.profileId,
        remarks: parsed.remarks || null,
      })
      .returning({ id: expenses.id, expenseCode: expenses.expenseCode });

    revalidatePath(EXPENSES_PATH);
    revalidatePath("/accounts/expenses");
    return created;
  });
}

const AdvanceExpenseSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(["approve", "reject", "mark_paid"]),
});

/**
 * Multi-step company expense approval chain:
 * pending -> team_lead_approved (Team Lead / Admin / Management)
 * team_lead_approved -> approved (Admin / Management)
 * approved -> paid (Accounts / Admin / Management)
 */
export async function advanceCompanyExpenseStatusAction(
  input: z.infer<typeof AdvanceExpenseSchema>,
) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const { id, action } = AdvanceExpenseSchema.parse(input);

    const [existing] = await db
      .select({ id: expenses.id, approvalStatus: expenses.approvalStatus })
      .from(expenses)
      .where(eq(expenses.id, id))
      .limit(1);

    if (!existing) {
      throw new Error("Expense not found.");
    }

    const isAdminOrMgmt = session.role === "admin" || session.role === "management";
    const isTeamLeadOrAbove = isAdminOrMgmt || session.role === "team_lead";
    const isAccountsOrAbove = isAdminOrMgmt || session.role === "accounts";

    let nextStatus: string;
    if (action === "reject") {
      if (!isTeamLeadOrAbove) {
        throw new Error("Forbidden: Only Team Lead, Management, or Admin can reject expenses.");
      }
      if (existing.approvalStatus === "paid") {
        throw new Error("Paid expenses cannot be rejected.");
      }
      nextStatus = "rejected";
    } else if (action === "mark_paid") {
      if (!isAccountsOrAbove) {
        throw new Error("Forbidden: Only Accounts, Management, or Admin can mark expenses paid.");
      }
      if (existing.approvalStatus !== "approved") {
        throw new Error("Expense must be approved before marking paid.");
      }
      nextStatus = "paid";
    } else {
      // approve
      if (existing.approvalStatus === "pending") {
        if (!isTeamLeadOrAbove) {
          throw new Error("Forbidden: Team Lead approval required.");
        }
        nextStatus = isAdminOrMgmt ? "approved" : "team_lead_approved";
      } else if (existing.approvalStatus === "team_lead_approved") {
        if (!isAdminOrMgmt) {
          throw new Error("Forbidden: Admin or Management approval required.");
        }
        nextStatus = "approved";
      } else {
        throw new Error(`Expense is already ${existing.approvalStatus}.`);
      }
    }

    await db
      .update(expenses)
      .set({
        approvalStatus: nextStatus,
        approvedBy: nextStatus === "approved" || nextStatus === "paid" ? session.profileId : undefined,
        paymentDate: nextStatus === "paid" ? todayInKarachi() : undefined,
      })
      .where(eq(expenses.id, id));

    revalidatePath(EXPENSES_PATH);
    revalidatePath("/accounts/expenses");
    return { id, approvalStatus: nextStatus };
  });
}
