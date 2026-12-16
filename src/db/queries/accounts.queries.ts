import "server-only";
import { and, count, desc, eq, inArray, or, sql } from "drizzle-orm";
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
import { resolveWindow } from "@/lib/pagination";
import { buildDealScopeWhere } from "./deals.queries";

/** Page/size pair passed from the page (URL `?page=&size=`). */
export interface PageQuery {
  page?: number;
  pageSize?: number;
}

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

/**
 * Travel deals paid directly to the insurance company have their receivable
 * excluded from company Accounts (old `excluded_from_receivable` flag).
 */
function buildAccountsReceivableWhere(scope: ServerVisibilityScope) {
  return and(
    eq(receivables.excludedFromReceivable, false),
    buildReceivableScope(scope),
  );
}

export async function getReceivablesList(scope: ServerVisibilityScope, params?: PageQuery) {
  const where = buildAccountsReceivableWhere(scope);
  const { limit, offset } = resolveWindow(params);

  const [items, totalRows] = await Promise.all([
    db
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
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(receivables).where(where),
  ]);

  return { items, total: Number(totalRows[0]?.total ?? 0) };
}

export async function getInvoicesList(scope: ServerVisibilityScope, params?: PageQuery) {
  const where = buildAccountsReceivableWhere(scope);
  const { limit, offset } = resolveWindow(params);

  const [items, totalRows] = await Promise.all([
    db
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
        paidDate: invoices.paidDate,
        paymentReference: invoices.paymentReference,
      })
      .from(invoices)
      .innerJoin(receivables, eq(invoices.receivableId, receivables.id))
      .leftJoin(clients, eq(invoices.clientId, clients.id))
      .leftJoin(deals, eq(invoices.dealId, deals.id))
      .where(where)
      .orderBy(desc(invoices.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(invoices)
      .innerJoin(receivables, eq(invoices.receivableId, receivables.id))
      .where(where),
  ]);

  return { items, total: Number(totalRows[0]?.total ?? 0) };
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
      paidDate: invoices.paidDate,
      paymentReference: invoices.paymentReference,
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

/** Deals + client display name for the manual invoice form. */
export async function getInvoiceDealOptions() {
  return db
    .select({
      id: deals.id,
      dealNumber: deals.dealNumber,
      clientName: clients.companyName,
      clientFullName: clients.fullName,
    })
    .from(deals)
    .leftJoin(clients, eq(deals.clientId, clients.id))
    .orderBy(desc(deals.createdAt))
    .limit(500);
}

export async function getPaymentsList(scope: ServerVisibilityScope, params?: PageQuery) {
  const where = buildAccountsReceivableWhere(scope);
  const { limit, offset } = resolveWindow(params);

  const [items, totalRows] = await Promise.all([
    db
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
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(payments)
      .innerJoin(receivables, eq(payments.receivableId, receivables.id))
      .where(where),
  ]);

  return { items, total: Number(totalRows[0]?.total ?? 0) };
}

export async function getPayablesList(categoryFilter?: "b2b_commission", params?: PageQuery) {
  const where = categoryFilter ? eq(payables.category, categoryFilter) : undefined;
  const { limit, offset } = resolveWindow(params);

  const [items, totalRows] = await Promise.all([
    db
      .select({
        id: payables.id,
        category: payables.category,
        payeeName: payables.payeeName,
        dealId: payables.dealId,
        dealNumber: deals.dealNumber,
        expenseId: payables.expenseId,
        taxRecordId: payables.taxRecordId,
        commissionPayableId: payables.commissionPayableId,
        description: payables.description,
        originalAmount: payables.originalAmount,
        paidAmount: payables.paidAmount,
        outstandingAmount: payables.outstandingAmount,
        dueDate: payables.dueDate,
        status: payables.status,
      })
      .from(payables)
      .leftJoin(deals, eq(payables.dealId, deals.id))
      .where(where)
      .orderBy(desc(payables.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(payables).where(where),
  ]);

  return { items, total: Number(totalRows[0]?.total ?? 0) };
}

export async function getTaxRecordsList(params?: PageQuery) {
  const { limit, offset } = resolveWindow(params);

  const [items, totalRows] = await Promise.all([
    db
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
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(taxRecords),
  ]);

  return { items, total: Number(totalRows[0]?.total ?? 0) };
}

export async function getSalesLedgerList(scope: ServerVisibilityScope, params?: PageQuery) {
  const scopeWhere = buildDealScopeWhere(scope);
  const { limit, offset } = resolveWindow(params);

  const [items, totalRows] = await Promise.all([
    db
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
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(deals).where(scopeWhere),
  ]);

  return { items, total: Number(totalRows[0]?.total ?? 0) };
}

export async function getInstallmentsList(scope: ServerVisibilityScope, params?: PageQuery) {
  const where = buildDealScopeWhere(scope);
  const { limit, offset } = resolveWindow(params);

  const [items, totalRows] = await Promise.all([
    db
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
      .limit(limit)
      .offset(offset),
    db
      .select({ total: count() })
      .from(dealInstallments)
      .innerJoin(deals, eq(dealInstallments.dealId, deals.id))
      .where(where),
  ]);

  return { items, total: Number(totalRows[0]?.total ?? 0) };
}

/** Accounts expense ledger: company expenses plus settled employee expenses. */
export async function getExpenseLedger(params?: PageQuery) {
  const { limit, offset } = resolveWindow(params);

  const [items, totalRows] = await Promise.all([
    db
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
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(expenses),
  ]);

  return { items, total: Number(totalRows[0]?.total ?? 0) };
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
      .from(receivables)
      .where(eq(receivables.excludedFromReceivable, false)),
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
