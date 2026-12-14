"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, ilike, sql, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { accountsAuditLog, invoices, receivables, clients, deals } from "@/db/schema";
import { assertManagementOrAdmin, getServerVisibilityScope } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import Decimal from "decimal.js";

import { todayInKarachi } from "@/lib/notifications";
const ApproveInvoiceSchema = z.object({
  invoiceId: z.string().uuid("Validation: Invalid invoice ID"),
});

const RejectInvoiceSchema = z.object({
  invoiceId: z.string().uuid("Validation: Invalid invoice ID"),
  rejectionReason: z
    .string()
    .min(10, "Validation: Rejection reason must be at least 10 characters"),
});

const MarkInvoiceSentSchema = z.object({
  invoiceId: z.string().uuid("Validation: Invalid invoice ID"),
  sentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid date format"),
});

/**
 * Approve a pending invoice (Admin or Management)
 */
export async function approveInvoiceAction(input: z.infer<typeof ApproveInvoiceSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = ApproveInvoiceSchema.parse(input);

    const invoice = await db.query.invoices.findFirst({
      where: eq(invoices.id, parsed.invoiceId),
    });

    if (!invoice) {
      throw new Error("Not Found: Invoice does not exist.");
    }

    // Add status and approval fields via raw SQL since they're not in schema yet
    await db.execute(sql`
      UPDATE invoices
      SET 
        status = 'approved',
        approved_by = ${session.profileId},
        approved_at = NOW(),
        updated_at = NOW()
      WHERE id = ${parsed.invoiceId}
    `);

    revalidatePath("/accounts/approvals");
    revalidatePath("/accounts/invoices");
    return { success: true, message: "Invoice approved successfully" };
  });
}

/**
 * Reject a pending invoice (Admin or Management)
 */
export async function rejectInvoiceAction(input: z.infer<typeof RejectInvoiceSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = RejectInvoiceSchema.parse(input);

    const invoice = await db.query.invoices.findFirst({
      where: eq(invoices.id, parsed.invoiceId),
    });

    if (!invoice) {
      throw new Error("Not Found: Invoice does not exist.");
    }

    await db.execute(sql`
      UPDATE invoices
      SET 
        status = 'rejected',
        rejection_reason = ${parsed.rejectionReason},
        rejected_by = ${session.profileId},
        rejected_at = NOW(),
        updated_at = NOW()
      WHERE id = ${parsed.invoiceId}
    `);

    revalidatePath("/accounts/approvals");
    revalidatePath("/accounts/invoices");
    return { success: true, message: "Invoice rejected" };
  });
}

/**
 * Mark invoice as sent (Admin or Management)
 */
export async function markInvoiceSentAction(input: z.infer<typeof MarkInvoiceSentSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = MarkInvoiceSentSchema.parse(input);

    const invoice = await db.query.invoices.findFirst({
      where: eq(invoices.id, parsed.invoiceId),
    });

    if (!invoice) {
      throw new Error("Not Found: Invoice does not exist.");
    }

    await db.execute(sql`
      UPDATE invoices
      SET 
        status = 'sent',
        sent_at = ${parsed.sentDate}::date,
        sent_by = ${session.profileId},
        updated_at = NOW()
      WHERE id = ${parsed.invoiceId}
    `);

    revalidatePath("/accounts/approvals");
    revalidatePath("/accounts/invoices");
    return { success: true, message: "Invoice marked as sent" };
  });
}

const CreateInvoiceSchema = z.object({
  dealId: z.string().uuid("Validation: Invalid deal ID"),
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
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid due date"),
  notes: z.string().trim().max(500).optional(),
});

function documentNumber(prefix: string) {
  const stamp = todayInKarachi().replace(/-/g, "");
  return `${prefix}-${stamp}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

/**
 * Create an invoice against a deal's receivable (Admin or Management).
 *
 * The invoice must belong to a receivable because the ledger and payment
 * allocation run off it; if the deal was never converted to a receivable we
 * create one from the deal's own premiums so the invoice is never orphaned.
 */
export async function createInvoiceAction(input: z.infer<typeof CreateInvoiceSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = CreateInvoiceSchema.parse(input);
    const amount = new Decimal(parsed.amount).toFixed(2);

    const deal = await db.query.deals.findFirst({
      where: eq(deals.id, parsed.dealId),
      columns: {
        id: true,
        dealNumber: true,
        clientId: true,
        teamId: true,
        assignedDoId: true,
        teamLeadId: true,
        grossPremium: true,
        netPremium: true,
      },
    });
    if (!deal) throw new Error("Not found: Deal does not exist.");

    const created = await db.transaction(async (tx) => {
      let receivable = await tx.query.receivables.findFirst({
        where: eq(receivables.dealId, deal.id),
        columns: { id: true },
      });

      if (!receivable) {
        const [inserted] = await tx
          .insert(receivables)
          .values({
            receivableNumber: documentNumber("RCV"),
            dealId: deal.id,
            clientId: deal.clientId,
            teamId: deal.teamId,
            assignedDoId: deal.assignedDoId,
            teamLeadId: deal.teamLeadId,
            grossPremium: deal.grossPremium ?? "0",
            netPremium: deal.netPremium ?? "0",
            totalAmount: deal.grossPremium ?? "0",
            paidAmount: "0",
            outstandingAmount: deal.grossPremium ?? "0",
            installmentCount: 1,
            status: "open",
          })
          .returning({ id: receivables.id });
        receivable = inserted;
      }

      const [invoice] = await tx
        .insert(invoices)
        .values({
          invoiceNumber: documentNumber("INV"),
          receivableId: receivable.id,
          dealId: deal.id,
          clientId: deal.clientId,
          issueDate: todayInKarachi(),
          dueDate: parsed.dueDate,
          totalAmount: amount,
          notes: parsed.notes || null,
          status: "pending_approval",
          createdBy: session.profileId,
        })
        .returning({ id: invoices.id, invoiceNumber: invoices.invoiceNumber });

      await tx.insert(accountsAuditLog).values({
        entityType: "invoice",
        entityId: invoice.id,
        action: "create",
        actorId: session.profileId,
        newValue: {
          invoiceNumber: invoice.invoiceNumber,
          dealNumber: deal.dealNumber,
          amount,
          dueDate: parsed.dueDate,
        },
      });

      return invoice;
    });

    revalidatePath("/accounts/invoices");
    revalidatePath("/accounts/approvals");
    revalidatePath("/accounts/receivables");
    revalidatePath(`/deals/${deal.id}`);
    return created;
  });
}

const SettleInvoiceSchema = z.object({
  invoiceId: z.string().uuid("Validation: Invalid invoice ID"),
  paidDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid paid date"),
  paymentReference: z.string().trim().min(1, "Validation: Payment reference is required").max(120),
});

/**
 * Settle / mark an invoice paid (Admin or Management).
 *
 * Deliberately does not touch the receivable: cash movements are recorded as
 * payments and allocated by the accounting triggers. This only records the
 * invoice lifecycle state and its audit trail.
 */
export async function settleInvoiceAction(input: z.infer<typeof SettleInvoiceSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = SettleInvoiceSchema.parse(input);

    const invoice = await db.query.invoices.findFirst({
      where: eq(invoices.id, parsed.invoiceId),
      columns: { id: true, invoiceNumber: true, status: true, totalAmount: true },
    });
    if (!invoice) throw new Error("Not found: Invoice does not exist.");
    if (invoice.status === "paid") throw new Error("Validation: Invoice is already settled.");
    if (invoice.status !== "approved" && invoice.status !== "sent") {
      throw new Error("Validation: Only approved or sent invoices can be settled.");
    }

    const settledAt = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(invoices)
        .set({
          status: "paid",
          paidDate: parsed.paidDate,
          paymentReference: parsed.paymentReference,
          settledBy: session.profileId,
          settledAt,
          updatedAt: settledAt,
        })
        .where(eq(invoices.id, parsed.invoiceId));

      await tx.insert(accountsAuditLog).values({
        entityType: "invoice",
        entityId: parsed.invoiceId,
        action: "settle",
        actorId: session.profileId,
        oldValue: { status: invoice.status, totalAmount: invoice.totalAmount },
        newValue: {
          status: "paid",
          paidDate: parsed.paidDate,
          paymentReference: parsed.paymentReference,
        },
      });
    });

    revalidatePath("/accounts/invoices");
    revalidatePath("/accounts/approvals");
    revalidatePath("/accounts/receivables");
    return { settled: true, settledBy: session.profileId };
  });
}

/**
 * Get invoices for approval dashboard (filtered by scope)
 */
export async function getInvoicesForApproval() {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();

    // Admin sees all, others see only their scope
    const invoicesList = await db
      .select({
        id: invoices.id,
        invoiceNumber: invoices.invoiceNumber,
        issueDate: invoices.issueDate,
        dueDate: invoices.dueDate,
        totalAmount: invoices.totalAmount,
        notes: invoices.notes,
        createdAt: invoices.createdAt,
        // These will be NULL until migration adds them
        status: sql<string>`COALESCE(invoices.status, 'draft')`,
        approvedAt: sql<Date | null>`invoices.approved_at`,
        rejectedAt: sql<Date | null>`invoices.rejected_at`,
        sentAt: sql<Date | null>`invoices.sent_at`,
        rejectionReason: sql<string | null>`invoices.rejection_reason`,
        paidDate: sql<string | null>`invoices.paid_date`,
        paymentReference: sql<string | null>`invoices.payment_reference`,
        // Related data
        clientId: clients.id,
        clientName: clients.fullName,
        clientCompany: clients.companyName,
        dealNumber: deals.dealNumber,
        dealId: deals.id,
      })
      .from(invoices)
      .leftJoin(clients, eq(invoices.clientId, clients.id))
      .leftJoin(deals, eq(invoices.dealId, deals.id))
      .where(
        scope.all
          ? undefined
          : scope.role === "team_lead"
            ? scope.ledTeamIds.length > 0
              ? inArray(deals.teamId, scope.ledTeamIds)
              : sql`false`
            : eq(deals.assignedDoId, scope.profileId),
      )
      .orderBy(sql`invoices.created_at DESC`);

    return invoicesList;
  });
}
