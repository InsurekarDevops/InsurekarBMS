import "server-only";
import { asc, eq, isNull } from "drizzle-orm";
import Decimal from "decimal.js";
import { db } from "@/db";
import {
  dealInstallments,
  dealStages,
  deals,
  insuranceTypes,
  payrollRuns,
  performanceReviews,
  profiles,
} from "@/db/schema";
import { todayInKarachi } from "@/lib/notifications";
import { installmentCollected, planDueTotal } from "@/lib/installments";

export async function loadPayrollCommissionReportData() {
  const todayIso = todayInKarachi();
  const defaultYear = Number(todayIso.slice(0, 4));
  const defaultMonth = Number(todayIso.slice(5, 7));

  const empRows = await db
    .select({
      id: profiles.id,
      fullName: profiles.fullName,
      email: profiles.email,
      commissionSharePercentage: profiles.commissionSharePercentage,
    })
    .from(profiles)
    .orderBy(asc(profiles.fullName));

  const dealRows = await db
    .select({
      id: deals.id,
      assignedDoId: deals.assignedDoId,
      insuranceTypeId: deals.insuranceTypeId,
      taggedPremium: deals.taggedPremium,
      commissionAfterTax: deals.commissionAfterTax,
      taggedYear: deals.taggedYear,
      taggedMonth: deals.taggedMonth,
      paymentReceiveDate: deals.paymentReceiveDate,
      dealDate: deals.dealDate,
      createdAt: deals.createdAt,
    })
    .from(deals)
    .innerJoin(dealStages, eq(deals.stageId, dealStages.id))
    .where(isNull(deals.deletedAt));

  const installmentRows = await db
    .select({
      dealId: dealInstallments.dealId,
      amount: dealInstallments.amount,
      grossPremium: dealInstallments.grossPremium,
      netPremium: dealInstallments.netPremium,
      paidAmount: dealInstallments.paidAmount,
      paymentStatus: dealInstallments.paymentStatus,
      paidDate: dealInstallments.paidDate,
      taggedMonth: dealInstallments.taggedMonth,
      taggedYear: dealInstallments.taggedYear,
    })
    .from(dealInstallments);

  const typeRows = await db
    .select({ id: insuranceTypes.id, name: insuranceTypes.name })
    .from(insuranceTypes);

  const payrollRows = await db
    .select({
      profileId: payrollRuns.profileId,
      periodYear: payrollRuns.periodYear,
      periodMonth: payrollRuns.periodMonth,
      netSalary: payrollRuns.netSalary,
    })
    .from(payrollRuns);

  const reviewRows = await db
    .select({
      profileId: performanceReviews.profileId,
      overallScore: performanceReviews.overallScore,
      okrs: performanceReviews.okrs,
    })
    .from(performanceReviews);

  const empMap = new Map(empRows.map((e) => [e.id, e]));
  const typeMap = new Map(typeRows.map((t) => [t.id, t.name]));
  const instByDeal = new Map<string, (typeof installmentRows)[number][]>();
  for (const inst of installmentRows) {
    const list = instByDeal.get(inst.dealId) ?? [];
    list.push(inst);
    instByDeal.set(inst.dealId, list);
  }

  const serializedDeals: Array<{
    assignedDoId: string | null;
    doName: string;
    productName: string;
    taggedAmount: number;
    commissionAmount: number;
    year: number;
    month: number;
  }> = [];

  for (const d of dealRows) {
    const emp = d.assignedDoId ? empMap.get(d.assignedDoId) : null;
    const sharePct = Number(emp?.commissionSharePercentage ?? 0);
    const fullTagged = new Decimal(d.taggedPremium ?? 0);
    const fullComm = new Decimal(d.commissionAfterTax ?? 0);
    const doName = emp ? emp.fullName || emp.email : "Unassigned";
    const productName = d.insuranceTypeId ? (typeMap.get(d.insuranceTypeId) ?? "Other") : "Other";

    const dealInsts = instByDeal.get(d.id) ?? [];
    if (dealInsts.length > 0) {
      const dueTotal = planDueTotal(dealInsts);
      if (dueTotal.lte(0)) continue;
      for (const inst of dealInsts) {
        const collected = installmentCollected(inst);
        if (collected.lte(0)) continue;
        const ratio = Decimal.min(1, collected.div(dueTotal));
        const tagged = Number(fullTagged.times(ratio).toFixed(2));
        const comm =
          sharePct > 0
            ? Number(((tagged * sharePct) / 100).toFixed(2))
            : Number(fullComm.times(ratio).toFixed(2));
        const instFallbackIso = String(
          inst.paidDate || d.paymentReceiveDate || d.dealDate || d.createdAt.toISOString(),
        ).slice(0, 10);
        const y = inst.taggedYear ?? Number(instFallbackIso.slice(0, 4));
        const m = inst.taggedMonth ?? Number(instFallbackIso.slice(5, 7));
        serializedDeals.push({
          assignedDoId: d.assignedDoId,
          doName,
          productName,
          taggedAmount: tagged,
          commissionAmount: comm,
          year: y,
          month: m,
        });
      }
      continue;
    }

    const tagged = Number(fullTagged.toFixed(2));
    const comm = sharePct > 0 ? (tagged * sharePct) / 100 : Number(fullComm.toFixed(2));
    const fallbackIso = String(d.paymentReceiveDate || d.dealDate || d.createdAt.toISOString()).slice(
      0,
      10,
    );
    const y = d.taggedYear ?? Number(fallbackIso.slice(0, 4));
    const m = d.taggedMonth ?? Number(fallbackIso.slice(5, 7));

    serializedDeals.push({
      assignedDoId: d.assignedDoId,
      doName,
      productName,
      taggedAmount: tagged,
      commissionAmount: comm,
      year: y,
      month: m,
    });
  }

  const serializedPayrolls = payrollRows.map((p) => {
    const emp = empMap.get(p.profileId);
    return {
      profileId: p.profileId,
      employeeName: emp ? emp.fullName || emp.email : "Employee",
      year: p.periodYear,
      month: p.periodMonth,
      netSalary: Number(p.netSalary ?? 0),
    };
  });

  const kpiAgg = new Map<
    string,
    { scores: number[]; okrProgresses: number[]; okrCount: number }
  >();
  for (const r of reviewRows) {
    const entry = kpiAgg.get(r.profileId) ?? { scores: [], okrProgresses: [], okrCount: 0 };
    if (r.overallScore != null) {
      entry.scores.push(Number(r.overallScore));
    }
    if (Array.isArray(r.okrs)) {
      for (const okr of r.okrs as Array<Record<string, unknown>>) {
        entry.okrCount += 1;
        const rawPct = okr?.progress ?? okr?.score ?? okr?.completion ?? okr?.achieved;
        const num = Number(rawPct);
        if (Number.isFinite(num)) {
          entry.okrProgresses.push(num);
        }
      }
    }
    kpiAgg.set(r.profileId, entry);
  }

  const kpis = Array.from(kpiAgg.entries())
    .filter(([, v]) => v.scores.length > 0 || v.okrCount > 0)
    .map(([profileId, v]) => ({
      profileId,
      score:
        v.scores.length > 0
          ? v.scores.reduce((a, b) => a + b, 0) / v.scores.length
          : null,
      okrProgress:
        v.okrProgresses.length > 0
          ? v.okrProgresses.reduce((a, b) => a + b, 0) / v.okrProgresses.length
          : null,
      okrCount: v.okrCount,
    }));

  return {
    defaultYear,
    defaultMonth,
    employees: empRows.map((e) => ({ value: e.id, label: e.fullName || e.email })),
    deals: serializedDeals,
    payrolls: serializedPayrolls,
    kpis,
  };
}
