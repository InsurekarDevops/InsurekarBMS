"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { z } from "zod";
import { db } from "@/db";
import { accountsAuditLog, deals, payables, payments, receivables, taxRecords } from "@/db/schema";
import {
  assertAccountsOrAbove,
  assertPermission,
  getServerVisibilityScopeForAccountsSections,
} from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const PAYMENT_METHODS = [
  "cash",
  "cheque",
  "ibft",
  "bank_transfer",
  "online",
  "other",
] as const;

const payableCategorySchema = z.enum(["commission", "b2b_commission", "tax", "expense", "other"]);

const CreatePayableSchema = z.object({
  category: payableCategorySchema,
  payeeName: z.string().trim().max(160).optional(),
  description: z.string().trim().max(500).optional(),
  originalAmount: z
    .string()
    .trim()
    .refine((value) => {
      try {
        const amount = new Decimal(value);
        return amount.gt(0) && amount.decimalPlaces() <= 2;
      } catch {
        return false;
      }
    }, "Validation: Enter an amount greater than zero with up to 2 decimals"),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid due date")
    .optional(),
});

/** Create a manual payable entry (Admin/Management only). */
export async function createPayableAction(input: z.input<typeof CreatePayableSchema>) {
  return safeActionHandler(async () => {
    const session = await assertAccountsOrAbove();
    const parsed = CreatePayableSchema.parse(input);
    const amount = new Decimal(parsed.originalAmount);

    const [created] = await db
      .insert(payables)
      .values({
        category: parsed.category,
        payeeName: parsed.payeeName || null,
        description: parsed.description || null,
        originalAmount: amount.toFixed(2),
        paidAmount: "0",
        dueDate: parsed.dueDate || null,
        status: "pending",
      })
      .returning({ id: payables.id });

    await db.insert(accountsAuditLog).values({
      entityType: "payable",
      entityId: created.id,
      action: "create",
      actorId: session.profileId,
      newValue: {
        category: parsed.category,
        payeeName: parsed.payeeName || null,
        originalAmount: amount.toFixed(2),
        dueDate: parsed.dueDate || null,
      },
    });

    revalidatePath("/accounts/payables");
    revalidatePath("/accounts/b2b");
    revalidatePath("/accounts");
    return created;
  });
}

const RecordPayablePaymentSchema = z.object({
  payableId: z.string().uuid("Validation: Invalid payable ID"),
  amount: z
    .string()
    .trim()
    .refine((value) => {
      try {
        const amount = new Decimal(value);
        return amount.gt(0) && amount.decimalPlaces() <= 2;
      } catch {
        return false;
      }
    }, "Validation: Enter an amount greater than zero with up to 2 decimals"),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid payment date"),
});

/**
 * Record a payment against a payable and keep its linked source record in sync
 * (commission payable, tax record, B2B transfer status). Admin/Management only.
 */
export async function recordPayablePaymentAction(
  input: z.input<typeof RecordPayablePaymentSchema>,
) {
  return safeActionHandler(async () => {
    const session = await assertAccountsOrAbove();
    const parsed = RecordPayablePaymentSchema.parse(input);
    const amount = new Decimal(parsed.amount);

    const payable = await db.query.payables.findFirst({
      where: eq(payables.id, parsed.payableId),
    });
    if (!payable) {
      throw new Error("Not found: Payable does not exist.");
    }
    if (payable.status === "paid" || payable.status === "cancelled") {
      throw new Error(`Validation: This payable is already ${payable.status}.`);
    }

    const original = new Decimal(payable.originalAmount);
    const paid = new Decimal(payable.paidAmount);
    const outstanding = payable.outstandingAmount
      ? new Decimal(payable.outstandingAmount)
      : Decimal.max(original.minus(paid), 0);

    if (amount.gt(outstanding)) {
      throw new Error(
        `Validation: Amount exceeds the outstanding balance of ${outstanding.toFixed(2)}.`,
      );
    }

    const newPaid = paid.plus(amount);
    const newOutstanding = Decimal.max(original.minus(newPaid), 0);
    const newStatus = newOutstanding.lte(0) ? "paid" : newPaid.gt(0) ? "partial" : "pending";

    await db.transaction(async (tx) => {
      await tx
        .update(payables)
        .set({
          paidAmount: newPaid.toFixed(2),
          paymentDate: parsed.paymentDate,
          status: newStatus,
          updatedAt: new Date(),
        })
        .where(eq(payables.id, payable.id));

      if (payable.commissionPayableId && newStatus === "paid") {
        await tx.execute(sql`
          UPDATE public.commission_payables
          SET status = 'paid', paid_date = ${parsed.paymentDate}
          WHERE id = ${payable.commissionPayableId}
        `);
      }

      if (payable.taxRecordId) {
        const tax = await tx.query.taxRecords.findFirst({
          where: eq(taxRecords.id, payable.taxRecordId),
          columns: { amount: true },
        });
        if (tax) {
          const taxPaid = Decimal.min(newPaid, new Decimal(tax.amount));
          const taxStatus = taxPaid.gte(new Decimal(tax.amount))
            ? "paid"
            : taxPaid.gt(0)
              ? "partial"
              : "unpaid";
          await tx
            .update(taxRecords)
            .set({ paidAmount: taxPaid.toFixed(2), status: taxStatus })
            .where(eq(taxRecords.id, payable.taxRecordId));
        }
      }

      if (payable.category === "b2b_commission" && payable.dealId && newStatus === "paid") {
        await tx
          .update(deals)
          .set({ b2bTransferStatus: "transferred", b2bTransferDate: parsed.paymentDate })
          .where(eq(deals.id, payable.dealId));
      }

      await tx.insert(accountsAuditLog).values({
        entityType: "payable",
        entityId: payable.id,
        action: "payment",
        actorId: session.profileId,
        oldValue: { paidAmount: payable.paidAmount, status: payable.status },
        newValue: {
          amount: amount.toFixed(2),
          paidAmount: newPaid.toFixed(2),
          paymentDate: parsed.paymentDate,
          status: newStatus,
        },
      });
    });

    revalidatePath("/accounts/payables");
    revalidatePath("/accounts/b2b");
    revalidatePath("/accounts/tax");
    revalidatePath("/accounts");
    return { paidAmount: newPaid.toFixed(2), status: newStatus };
  });
}

const RecordTaxPaymentSchema = z.object({
  taxRecordId: z.string().uuid("Validation: Invalid tax record ID"),
  amount: z
    .string()
    .trim()
    .refine((value) => {
      try {
        const amount = new Decimal(value);
        return amount.gt(0) && amount.decimalPlaces() <= 2;
      } catch {
        return false;
      }
    }, "Validation: Enter an amount greater than zero with up to 2 decimals"),
});

/** Record a tax/WHT payment. Admin/Management only (company-wide ledger). */
export async function recordTaxPaymentAction(input: z.input<typeof RecordTaxPaymentSchema>) {
  return safeActionHandler(async () => {
    const session = await assertAccountsOrAbove();
    const parsed = RecordTaxPaymentSchema.parse(input);
    const amount = new Decimal(parsed.amount);

    const record = await db.query.taxRecords.findFirst({
      where: eq(taxRecords.id, parsed.taxRecordId),
    });
    if (!record) {
      throw new Error("Not found: Tax record does not exist.");
    }
    if (record.status === "paid") {
      throw new Error("Validation: This tax record is already paid.");
    }

    const total = new Decimal(record.amount);
    const paid = new Decimal(record.paidAmount);
    const outstanding = Decimal.max(total.minus(paid), 0);
    if (amount.gt(outstanding)) {
      throw new Error(
        `Validation: Amount exceeds the outstanding tax of ${outstanding.toFixed(2)}.`,
      );
    }

    const newPaid = paid.plus(amount);
    const status = newPaid.gte(total) ? "paid" : newPaid.gt(0) ? "partial" : "unpaid";

    await db.transaction(async (tx) => {
      await tx
        .update(taxRecords)
        .set({ paidAmount: newPaid.toFixed(2), status })
        .where(eq(taxRecords.id, record.id));

      await tx.insert(accountsAuditLog).values({
        entityType: "tax_record",
        entityId: record.id,
        action: "payment",
        actorId: session.profileId,
        oldValue: { paidAmount: record.paidAmount, status: record.status },
        newValue: { amount: amount.toFixed(2), paidAmount: newPaid.toFixed(2), status },
      });
    });

    revalidatePath("/accounts/tax");
    revalidatePath("/accounts");
    return { paidAmount: newPaid.toFixed(2), status };
  });
}

const RecordReceivablePaymentSchema = z.object({
  receivableId: z.string().uuid("Validation: Invalid receivable ID"),
  amount: z
    .string()
    .trim()
    .refine((value) => {
      try {
        const amount = new Decimal(value);
        return amount.gt(0) && amount.decimalPlaces() <= 2;
      } catch {
        return false;
      }
    }, "Validation: Enter an amount greater than zero with up to 2 decimals"),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid payment date"),
  paymentMethod: z.enum(PAYMENT_METHODS),
  transactionReference: z.string().trim().max(120).optional(),
  ibftReference: z.string().trim().max(120).optional(),
  chequeNumber: z.string().trim().max(60).optional(),
  cashVoucherNumber: z.string().trim().max(60).optional(),
  receivingBank: z.string().trim().max(120).optional(),
  receivingAccount: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
});

/**
 * Record a client payment against a receivable (Admin/Management by default,
 * or a role explicitly granted `operations.payments.add`).
 *
 * The insertion alone is enough: the database trigger `tg_payment_apply`
 * allocates FIFO across the receivable's installments and keeps the receivable
 * and installment totals in sync, so money is never written twice here.
 */
export async function recordReceivablePaymentAction(
  input: z.input<typeof RecordReceivablePaymentSchema>,
) {
  return safeActionHandler(async () => {
    const session = await assertPermission("operations.payments", "add");
    const parsed = RecordReceivablePaymentSchema.parse(input);
    const amount = new Decimal(parsed.amount);

    const receivable = await db.query.receivables.findFirst({
      where: eq(receivables.id, parsed.receivableId),
      columns: {
        id: true,
        receivableNumber: true,
        dealId: true,
        clientId: true,
        teamId: true,
        teamLeadId: true,
        assignedDoId: true,
        totalAmount: true,
        paidAmount: true,
        outstandingAmount: true,
        status: true,
      },
    });
    if (!receivable) {
      throw new Error("Not found: Receivable does not exist.");
    }

    const scope = await getServerVisibilityScopeForAccountsSections();
    if (!scope.all) {
      const allowed =
        scope.role === "team_lead"
          ? (receivable.teamId !== null && scope.ledTeamIds.includes(receivable.teamId)) ||
            receivable.teamLeadId === scope.profileId ||
            receivable.assignedDoId === scope.profileId
          : receivable.assignedDoId === scope.profileId;
      if (!allowed) {
        throw new Error("Forbidden: Access denied to this receivable.");
      }
    }

    if (receivable.status === "paid" || receivable.status === "cancelled") {
      throw new Error(`Validation: This receivable is already ${receivable.status}.`);
    }

    const outstanding = new Decimal(receivable.outstandingAmount);
    if (amount.gt(outstanding)) {
      throw new Error(
        `Validation: Amount exceeds the outstanding balance of ${outstanding.toFixed(2)}.`,
      );
    }

    const created = await db.transaction(async (tx) => {
      const [payment] = await tx
        .insert(payments)
        .values({
          receivableId: parsed.receivableId,
          amount: amount.toFixed(2),
          paymentDate: parsed.paymentDate,
          paymentMethod: parsed.paymentMethod,
          transactionReference: parsed.transactionReference || null,
          ibftReference: parsed.ibftReference || null,
          chequeNumber: parsed.chequeNumber || null,
          cashVoucherNumber: parsed.cashVoucherNumber || null,
          receivingBank: parsed.receivingBank || null,
          receivingAccount: parsed.receivingAccount || null,
          receivedBy: session.profileId,
          notes: parsed.notes || null,
        })
        .returning();

      await tx.insert(accountsAuditLog).values({
        entityType: "payment",
        entityId: payment.id,
        action: "create",
        actorId: session.profileId,
        newValue: {
          receivableId: parsed.receivableId,
          receivableNumber: receivable.receivableNumber,
          dealId: receivable.dealId,
          amount: amount.toFixed(2),
          paymentDate: parsed.paymentDate,
          paymentMethod: parsed.paymentMethod,
          transactionReference: parsed.transactionReference || null,
        },
      });

      return payment;
    });

    revalidatePath("/accounts/receivables");
    revalidatePath("/accounts/payments");
    revalidatePath("/accounts");
    revalidatePath("/dashboard");
    revalidatePath(`/deals/${receivable.dealId}`);
    return created;
  });
}
