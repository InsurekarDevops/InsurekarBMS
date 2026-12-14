"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import Decimal from "decimal.js";
import { db } from "@/db";
import { expenses } from "@/db/schema";
import { assertPermission } from "@/lib/rbac";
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
        approvalStatus: "approved",
        approvedBy: session.profileId,
        createdBy: session.profileId,
        remarks: parsed.remarks || null,
      })
      .returning({ id: expenses.id, expenseCode: expenses.expenseCode });

    revalidatePath(EXPENSES_PATH);
    revalidatePath("/accounts/expenses");
    return created;
  });
}
