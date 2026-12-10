import "server-only";
import { count, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  dealInstallments,
  deals,
  expenses,
  expenseCategories,
  invoices,
  payables,
  payments,
  profiles,
  receivables,
  taxRecords,
} from "@/db/schema";
import type { ServerVisibilityScope } from "@/lib/rbac";
import { buildDealScopeWhere } from "./deals.queries";

function buildReceivableScope(scope: ServerVisibilityScope) {
  if (scope.all) return undefined;
  if (scope.role === "team_lead") {
    return scope.ledTeamIds.length > 0
      ? or(
          inArray(receivables.teamId, scope.ledTeamIds),
          eq(receivables.teamLeadId, scope.profileId),
          eq(receivables.assignedDoId, scope.profileId),
        )
      : or(
          eq(receivables.teamLeadId, scope.profileId),
          eq(receivables.assignedDoId, scope.profileId),
        );
  }
  return eq(receivables.assignedDoId, scope.profileId);
}

export async function getReceivablesList(scope: ServerVisibilityScope) {
  const where = buildReceivableScope(scope);
  return db
    .select({
      id: receivables.id,
      receivableNumber: receivables.receivableNumber,
      dealId: receivables.dealId,
      dealNumber: deals.dealNumber,
      clientId: receivables.clientId,
      clientName: clients.companyName,
      totalAmount: receivables.totalAmount,
      paidAmount: receivables.paidAmount,
      outstandingAmount: receivables.outstandingAmount,
      firstDueDate: receivables.firstDueDate,
      status: receivables.status,
    })
    .from(receivables)
    .leftJoin(clients, eq(receivables.clientId, clients.id))
    .leftJoin(deals, eq(receivables.dealId, deals.id))
    .where(where)
    .orderBy(desc(receivables.createdAt))
    .limit(100);
}

export async function getInvoicesList(scope: ServerVisibilityScope) {
  const where = buildReceivableScope(scope);
  return db
    .select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      dealId: invoices.dealId,
      dealNumber: deals.dealNumber,
      clientId: invoices.clientId,
      clientName: clients.companyName,
      issueDate: invoices.issueDate,
      dueDate: invoices.dueDate,
      totalAmount: invoices.totalAmount,
      status: invoices.status,
      approvedAt: invoices.approvedAt,
      rejectedAt: invoices.rejectedAt,
      sentAt: invoices.sentAt,
      rejectionReason: invoices.rejectionReason,
    })
    .from(invoices)
    .innerJoin(receivables, eq(invoices.receivableId, receivables.id))
    .leftJoin(clients, eq(invoices.clientId, clients.id))
    .leftJoin(deals, eq(invoices.dealId, deals.id))
    .where(where)
    .orderBy(desc(invoices.createdAt))
    .limit(100);
}

/** All invoices, for the approval queue (Admin/Management only). */
export async function getInvoiceApprovalQueue() {
  return db
    .select({
      id: invoices.id,
      invoiceNumber: invoices.invoiceNumber,
      issueDate: invoices.issueDate,
      dueDate: invoices.dueDate,
      totalAmount: invoices.totalAmount,
      notes: invoices.notes,
      status: invoices.status,
      approvedAt: invoices.approvedAt,
      rejectedAt: invoices.rejectedAt,
      sentAt: invoices.sentAt,
      rejectionReason: invoices.rejectionReason,
      clientId: invoices.clientId,
      clientName: clients.fullName,
      clientCompany: clients.companyName,
      dealId: invoices.dealId,
      dealNumber: deals.dealNumber,
      creatorName: profiles.fullName,
    })
    .from(invoices)
    .leftJoin(clients, eq(invoices.clientId, clients.id))
    .leftJoin(deals, eq(invoices.dealId, deals.id))
    .leftJoin(profiles, eq(invoices.createdBy, profiles.id))
    .orderBy(desc(invoices.createdAt))
    .limit(200);
}

export async function getPaymentsList(scope: ServerVisibilityScope) {
  const where = buildReceivableScope(scope);
  return db
    .select({
      id: payments.id,
      receivableId: receivables.id,
      receivableNumber: receivables.receivableNumber,
      dealId: receivables.dealId,
      dealNumber: deals.dealNumber,
      clientId: receivables.clientId,
      clientName: clients.companyName,
      amount: payments.amount,
      paymentDate: payments.paymentDate,
      paymentMethod: payments.paymentMethod,
      transactionReference: payments.transactionReference,
      receivingBank: payments.receivingBank,
    })
    .from(payments)
    .innerJoin(receivables, eq(payments.receivableId, receivables.id))
    .leftJoin(deals, eq(receivables.dealId, deals.id))
    .leftJoin(clients, eq(receivables.clientId, clients.id))
    .where(where)
    .orderBy(desc(payments.createdAt))
    .limit(100);
}

export async function getPayablesList(categoryFilter?: "b2b_commission") {
  return db
    .select({
      id: payables.id,
      category: payables.category,
      payeeName: payables.payeeName,
      dealId: payables.dealId,
      dealNumber: deals.dealNumber,
      expenseId: payables.expenseId,
      description: payables.description,
      originalAmount: payables.originalAmount,
      paidAmount: payables.paidAmount,
      outstandingAmount: payables.outstandingAmount,
      dueDate: payables.dueDate,
      status: payables.status,
    })
    .from(payables)
    .leftJoin(deals, eq(payables.dealId, deals.id))
    .where(categoryFilter ? eq(payables.category, categoryFilter) : undefined)
    .orderBy(desc(payables.createdAt))
    .limit(100);
}

export async function getTaxRecordsList() {
  return db
    .select({
      id: taxRecords.id,
      taxType: taxRecords.taxType,
      sourceType: taxRecords.sourceType,
      dealId: taxRecords.dealId,
      dealNumber: deals.dealNumber,
      clientId: taxRecords.clientId,
      clientName: clients.companyName,
      baseAmount: taxRecords.baseAmount,
      rate: taxRecords.rate,
      amount: taxRecords.amount,
      paidAmount: taxRecords.paidAmount,
      status: taxRecords.status,
      periodDate: taxRecords.periodDate,
    })
    .from(taxRecords)
    .leftJoin(deals, eq(taxRecords.dealId, deals.id))
    .leftJoin(clients, eq(taxRecords.clientId, clients.id))
    .orderBy(desc(taxRecords.periodDate))
    .limit(100);
}

export async function getSalesLedgerList(scope: ServerVisibilityScope) {
  const scopeWhere = buildDealScopeWhere(scope);
  return db
    .select({
      id: deals.id,
      dealNumber: deals.dealNumber,
      clientId: deals.clientId,
      clientName: clients.companyName,
      grossPremium: deals.grossPremium,
      netPremium: deals.netPremium,
      commissionAfterTax: deals.commissionAfterTax,
      createdAt: deals.createdAt,
    })
    .from(deals)
    .leftJoin(clients, eq(deals.clientId, clients.id))
    .where(scopeWhere)
    .orderBy(desc(deals.createdAt))
    .limit(100);
}

export async function getInstallmentsList(scope: ServerVisibilityScope) {
  const where = buildDealScopeWhere(scope);

  return db
    .select({
      id: dealInstallments.id,
      dealId: dealInstallments.dealId,
      dealNumber: deals.dealNumber,
      clientId: deals.clientId,
      clientName: clients.companyName,
      installmentNumber: dealInstallments.installmentNumber,
      label: dealInstallments.label,
      dueDate: dealInstallments.dueDate,
      grossPremium: dealInstallments.grossPremium,
      amount: dealInstallments.amount,
      paidAmount: dealInstallments.paidAmount,
      paymentStatus: dealInstallments.paymentStatus,
    })
    .from(dealInstallments)
    .innerJoin(deals, eq(dealInstallments.dealId, deals.id))
    .leftJoin(clients, eq(deals.clientId, clients.id))
    .where(where)
    .orderBy(desc(dealInstallments.createdAt))
    .limit(100);
}

/** Accounts expense ledger: company expenses plus settled employee expenses. */
export async function getExpenseLedger() {
  return db
    .select({
      id: expenses.id,
      expenseCode: expenses.expenseCode,
      categoryName: expenseCategories.name,
      employeeExpenseId: expenses.employeeExpenseId,
      amount: expenses.amount,
      taxAmount: expenses.taxAmount,
      vendor: expenses.vendor,
      invoiceNumber: expenses.invoiceNumber,
      expenseDate: expenses.expenseDate,
      paymentDate: expenses.paymentDate,
      approvalStatus: expenses.approvalStatus,
      remarks: expenses.remarks,
    })
    .from(expenses)
    .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
    .orderBy(desc(expenses.expenseDate))
    .limit(200);
}

export async function getAccountsSummaryReport() {
  const [recvAgg, payAgg, taxAgg, expenseAgg] = await Promise.all([
    db
      .select({
        count: count(),
        total: sql<string>`COALESCE(SUM(${receivables.totalAmount}), 0)::text`,
        paid: sql<string>`COALESCE(SUM(${receivables.paidAmount}), 0)::text`,
        outstanding: sql<string>`COALESCE(SUM(${receivables.outstandingAmount}), 0)::text`,
      })
      .from(receivables),
    db
      .select({
        count: count(),
        total: sql<string>`COALESCE(SUM(${payables.originalAmount}), 0)::text`,
        paid: sql<string>`COALESCE(SUM(${payables.paidAmount}), 0)::text`,
      })
      .from(payables),
    db
      .select({
        count: count(),
        total: sql<string>`COALESCE(SUM(${taxRecords.amount}), 0)::text`,
        paid: sql<string>`COALESCE(SUM(${taxRecords.paidAmount}), 0)::text`,
      })
      .from(taxRecords),
    db
      .select({
        count: count(),
        total: sql<string>`COALESCE(SUM(${expenses.amount}), 0)::text`,
      })
      .from(expenses),
  ]);

  return {
    receivables: recvAgg[0],
    payables: payAgg[0],
    taxes: taxAgg[0],
    expenses: expenseAgg[0],
  };
}
