"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, ilike, sql, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { invoices, receivables, clients, deals } from "@/db/schema";
import { assertManagementOrAdmin, getServerVisibilityScope } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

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
  clientId: z.string().uuid("Validation: Invalid client ID"),
  amount: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Validation: Enter a valid amount"),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid due date"),
  notes: z.string().trim().max(500).optional(),
});

/**
 * Create a new invoice for a deal (Admin or Management)
 */
export async function createInvoiceAction(input: z.infer<typeof CreateInvoiceSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = CreateInvoiceSchema.parse(input);
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}`;

    const [created] = await db.execute(sql`
      INSERT INTO public.invoices (
        deal_id, client_id, invoice_number, total_amount, due_date, status, notes, created_by
      ) VALUES (
        ${parsed.dealId}, ${parsed.clientId}, ${invoiceNumber}, ${parsed.amount}, ${parsed.dueDate}, 'pending_approval', ${parsed.notes || null}, ${session.profileId}
      )
      RETURNING *
    `);

    revalidatePath("/accounts/approvals");
    revalidatePath("/accounts/invoices");
    return created;
  });
}

const SettleInvoiceSchema = z.object({
  invoiceId: z.string().uuid("Validation: Invalid invoice ID"),
  paidDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid paid date"),
  paymentReference: z.string().trim().min(1, "Validation: Payment reference is required").max(120),
});

/**
 * Settle / mark an invoice paid and link with Accounts (Admin or Management)
 */
export async function settleInvoiceAction(input: z.infer<typeof SettleInvoiceSchema>) {
  return safeActionHandler(async () => {
    const session = await assertManagementOrAdmin();
    const parsed = SettleInvoiceSchema.parse(input);

    await db.execute(sql`
      UPDATE public.invoices
      SET
        status = 'paid',
        paid_date = ${parsed.paidDate},
        payment_reference = ${parsed.paymentReference},
        updated_at = NOW()
      WHERE id = ${parsed.invoiceId}
    `);

    revalidatePath("/accounts/approvals");
    revalidatePath("/accounts/invoices");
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
