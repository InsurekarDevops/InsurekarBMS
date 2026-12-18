import "server-only";
import Decimal from "decimal.js";
import { count, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  deals,
  dispatchRecords,
  expenseCategories,
  expenses,
  payables,
  payrollRuns,
  profiles,
  refundDocuments,
  refundRemarks,
  refunds,
  reimbursements,
  underwritingRequests,
} from "@/db/schema";
import type { ServerVisibilityScope } from "@/lib/rbac";
import { getDealPlanRatios } from "@/db/queries/deals.queries";

export async function getOperationsOverviewCounts() {
  const [uwCount, refundCount, dispatchCount, expenseAgg, payrollAgg] = await Promise.all([
    db.select({ total: count() }).from(underwritingRequests),
    db.select({ total: count() }).from(refunds),
    db.select({ total: count() }).from(dispatchRecords),
    db
      .select({
        total: count(),
        amount: sql<string>`COALESCE(SUM(${expenses.amount}), 0)::text`,
      })
      .from(expenses),
    db
      .select({
        total: count(),
        net: sql<string>`COALESCE(SUM(${payrollRuns.netSalary}), 0)::text`,
      })
      .from(payrollRuns),
  ]);

  return {
    underwritingCount: Number(uwCount[0]?.total ?? 0),
    refundCount: Number(refundCount[0]?.total ?? 0),
    dispatchCount: Number(dispatchCount[0]?.total ?? 0),
    expenseCount: Number(expenseAgg[0]?.total ?? 0),
    expenseTotal: expenseAgg[0]?.amount ?? "0",
    payrollCount: Number(payrollAgg[0]?.total ?? 0),
    payrollTotal: payrollAgg[0]?.net ?? "0",
  };
}

export async function getUnderwritingList(scope: ServerVisibilityScope) {
  const where = scope.all
    ? undefined
    : scope.role === "team_lead" && scope.ledTeamIds.length > 0
      ? or(
          inArray(underwritingRequests.teamId, scope.ledTeamIds),
          eq(underwritingRequests.agentId, scope.profileId),
        )
      : eq(underwritingRequests.agentId, scope.profileId);

  return db
    .select({
      id: underwritingRequests.id,
      requestNo: underwritingRequests.requestNo,
      clientName: clients.companyName,
      insuranceClass: underwritingRequests.insuranceClass,
      product: underwritingRequests.product,
      estimatedPremium: underwritingRequests.estimatedPremium,
      requestDate: underwritingRequests.requestDate,
      status: underwritingRequests.status,
    })
    .from(underwritingRequests)
    .leftJoin(clients, eq(underwritingRequests.clientId, clients.id))
    .where(where)
    .orderBy(desc(underwritingRequests.createdAt))
    .limit(100);
}

export async function getPayrollList() {
  return db
    .select({
      id: payrollRuns.id,
      employeeName: profiles.fullName,
      periodYear: payrollRuns.periodYear,
      periodMonth: payrollRuns.periodMonth,
      grossSalary: payrollRuns.grossSalary,
      deductions: payrollRuns.deductions,
      netSalary: payrollRuns.netSalary,
      status: payrollRuns.status,
    })
    .from(payrollRuns)
    .leftJoin(profiles, eq(payrollRuns.profileId, profiles.id))
    .orderBy(desc(payrollRuns.periodYear), desc(payrollRuns.periodMonth))
    .limit(100);
}

export async function getExpensesList() {
  return db
    .select({
      id: expenses.id,
      expenseCode: expenses.expenseCode,
      vendor: expenses.vendor,
      expenseDate: expenses.expenseDate,
      amount: expenses.amount,
      taxAmount: expenses.taxAmount,
      approvalStatus: expenses.approvalStatus,
    })
    .from(expenses)
    .orderBy(desc(expenses.expenseDate))
    .limit(100);
}

export async function getReimbursementsList(scope: ServerVisibilityScope) {
  const where = scope.all ? undefined : eq(reimbursements.employeeId, scope.profileId);

  return db
    .select({
      id: reimbursements.id,
      requestCode: reimbursements.requestCode,
      employeeName: profiles.fullName,
      categoryId: reimbursements.categoryId,
      categoryName: expenseCategories.name,
      description: reimbursements.description,
      expenseDate: reimbursements.expenseDate,
      amount: reimbursements.amount,
      status: reimbursements.status,
      attachmentUrl: reimbursements.attachmentUrl,
      remarks: reimbursements.remarks,
      rejectionReason: reimbursements.rejectionReason,
      submittedAt: reimbursements.submittedAt,
    })
    .from(reimbursements)
    .leftJoin(profiles, eq(reimbursements.employeeId, profiles.id))
    .leftJoin(expenseCategories, eq(reimbursements.categoryId, expenseCategories.id))
    .where(where)
    .orderBy(desc(reimbursements.createdAt))
    .limit(100);
}

/**
 * Reimbursement categories live under the `reimbursement` expense-category
 * parent. Fall back to root categories when the parent has not been seeded.
 */
export async function getReimbursementCategories() {
  const all = await db
    .select({
      id: expenseCategories.id,
      name: expenseCategories.name,
      parentId: expenseCategories.parentId,
      slug: expenseCategories.slug,
    })
    .from(expenseCategories)
    .orderBy(expenseCategories.name);

  const parent = all.find((category) => category.slug === "reimbursement");
  if (parent) {
    return all
      .filter((category) => category.parentId === parent.id)
      .map(({ id, name }) => ({ id, name }));
  }
  return all.filter((category) => !category.parentId).map(({ id, name }) => ({ id, name }));
}

export async function getDispatchList() {
  return db
    .select({
      id: dispatchRecords.id,
      recordKind: dispatchRecords.recordKind,
      clientId: dispatchRecords.clientId,
      clientName: dispatchRecords.clientName,
      documentType: dispatchRecords.documentType,
      trackingNumber: dispatchRecords.trackingNumber,
      dispatchDate: dispatchRecords.dispatchDate,
      documentStatus: dispatchRecords.documentStatus,
      description: dispatchRecords.description,
      dispatcherName: dispatchRecords.dispatcherName,
      receiverName: dispatchRecords.receiverName,
      cardCount: dispatchRecords.cardCount,
      chequeNumber: dispatchRecords.chequeNumber,
      chequePayee: dispatchRecords.chequePayee,
      chequeAmount: dispatchRecords.chequeAmount,
      chequeStatus: dispatchRecords.chequeStatus,
    })
    .from(dispatchRecords)
    .orderBy(desc(dispatchRecords.dispatchDate))
    .limit(200);
}

/** Light client list for the dispatch picker (id + display name only). */
export async function getClientOptions() {
  return db
    .select({
      id: clients.id,
      companyName: clients.companyName,
      fullName: clients.fullName,
    })
    .from(clients)
    .orderBy(clients.companyName)
    .limit(1000);
}

/** Expense categories with their parent, so the form can cascade. */
export async function getExpenseCategories() {
  return db
    .select({
      id: expenseCategories.id,
      name: expenseCategories.name,
      parentId: expenseCategories.parentId,
    })
    .from(expenseCategories)
    .orderBy(expenseCategories.name);
}

export async function getRefundsList(scope: ServerVisibilityScope) {
  const where = scope.all ? undefined : eq(refunds.doUserId, scope.profileId);

  return db
    .select({
      id: refunds.id,
      srNo: refunds.srNo,
      name: refunds.name,
      policyNo: refunds.policyNo,
      agentName: refunds.agentName,
      doName: refunds.doName,
      premium: refunds.premium,
      refunded: refunds.refunded,
      refundProcessDate: refunds.refundProcessDate,
      status: refunds.status,
    })
    .from(refunds)
    .where(where)
    .orderBy(desc(refunds.createdAt))
    .limit(100);
}

export async function getRefundExtras(refundIds: string[]) {
  if (refundIds.length === 0) {
    return { remarks: new Map<string, string>(), documents: [] as RefundDocumentRow[] };
  }

  const [remarkRows, docRows] = await Promise.all([
    db
      .select({ refundId: refundRemarks.refundId, remarks: refundRemarks.remarks })
      .from(refundRemarks)
      .where(inArray(refundRemarks.refundId, refundIds)),
    db
      .select({
        id: refundDocuments.id,
        refundId: refundDocuments.refundId,
        documentType: refundDocuments.documentType,
        fileName: refundDocuments.fileName,
        storagePath: refundDocuments.storagePath,
      })
      .from(refundDocuments)
      .where(inArray(refundDocuments.refundId, refundIds)),
  ]);

  return {
    remarks: new Map(remarkRows.map((row) => [row.refundId, row.remarks ?? ""])),
    documents: docRows,
  };
}

export type RefundDocumentRow = {
  id: string;
  refundId: string;
  documentType: string;
  fileName: string;
  storagePath: string;
};

export async function getCommissionPayablesList() {
  return db
    .select({
      id: payables.id,
      payeeName: payables.payeeName,
      description: payables.description,
      originalAmount: payables.originalAmount,
      paidAmount: payables.paidAmount,
      dueDate: payables.dueDate,
      status: payables.status,
    })
    .from(payables)
    .where(eq(payables.category, "commission"))
    .orderBy(desc(payables.createdAt))
    .limit(100);
}

export async function getEmployeePerformanceList() {
  const [profileRows, dealRows] = await Promise.all([
    db
      .select({ id: profiles.id, fullName: profiles.fullName, email: profiles.email })
      .from(profiles),
    db
      .select({
        id: deals.id,
        assignedDoId: deals.assignedDoId,
        grossPremium: deals.grossPremium,
        taggedPremium: deals.taggedPremium,
      })
      .from(deals),
  ]);
  const planRatios = await getDealPlanRatios(dealRows.map((d) => d.id));

  const stats = new Map<
    string,
    { dealCount: number; grossSum: Decimal; taggedSum: Decimal }
  >();
  for (const d of dealRows) {
    if (!d.assignedDoId) continue;
    const current = stats.get(d.assignedDoId) ?? {
      dealCount: 0,
      grossSum: new Decimal(0),
      taggedSum: new Decimal(0),
    };
    current.dealCount += 1;
    current.grossSum = current.grossSum.plus(new Decimal(d.grossPremium ?? 0));
    current.taggedSum = current.taggedSum.plus(
      new Decimal(d.taggedPremium ?? 0).times(planRatios.get(d.id) ?? new Decimal(1)),
    );
    stats.set(d.assignedDoId, current);
  }

  return profileRows
    .map((profile) => {
      const current = stats.get(profile.id) ?? {
        dealCount: 0,
        grossSum: new Decimal(0),
        taggedSum: new Decimal(0),
      };
      return {
        id: profile.id,
        fullName: profile.fullName,
        email: profile.email,
        dealCount: current.dealCount,
        grossSum: current.grossSum.toFixed(2),
        taggedSum: current.taggedSum.toFixed(2),
      };
    })
    .sort(
      (a, b) =>
        new Decimal(b.grossSum).comparedTo(a.grossSum) ||
        String(a.fullName ?? "").localeCompare(String(b.fullName ?? "")),
    )
    .slice(0, 100);
}
