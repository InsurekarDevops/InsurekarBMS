import { asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  dealStages,
  deals,
  performanceReviews,
  insuranceTypes,
  payrollRuns,
  profiles,
} from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { todayInKarachi } from "@/lib/notifications";
import { PayrollCommissionReportClient } from "@/components/hrms/PayrollCommissionReportClient";

export const dynamic = "force-dynamic";

export default async function HrmsPayrollReportsPage() {
  await assertManagementOrAdmin();

  const todayIso = todayInKarachi();
  const defaultYear = Number(todayIso.slice(0, 4));
  const defaultMonth = Number(todayIso.slice(5, 7));

  const [empRows, dealRows, typeRows, payrollRows, reviewRows] = await Promise.all([
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        commissionSharePercentage: profiles.commissionSharePercentage,
      })
      .from(profiles)
      .orderBy(asc(profiles.fullName)),
    db
      .select({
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
      .where(isNull(deals.deletedAt)),
    db.select({ id: insuranceTypes.id, name: insuranceTypes.name }).from(insuranceTypes),
    db
      .select({
        profileId: payrollRuns.profileId,
        periodYear: payrollRuns.periodYear,
        periodMonth: payrollRuns.periodMonth,
        netSalary: payrollRuns.netSalary,
      })
      .from(payrollRuns),
    db
      .select({
        profileId: performanceReviews.profileId,
        overallScore: performanceReviews.overallScore,
      })
      .from(performanceReviews),
  ]);

  const empMap = new Map(empRows.map((e) => [e.id, e]));
  const typeMap = new Map(typeRows.map((t) => [t.id, t.name]));

  const serializedDeals = dealRows.map((d) => {
    const emp = d.assignedDoId ? empMap.get(d.assignedDoId) : null;
    const sharePct = Number(emp?.commissionSharePercentage ?? 0);
    const tagged = Number(d.taggedPremium ?? 0);
    const comm = sharePct > 0 ? (tagged * sharePct) / 100 : Number(d.commissionAfterTax ?? 0);
    const fallbackIso = String(d.paymentReceiveDate || d.dealDate || d.createdAt.toISOString()).slice(
      0,
      10,
    );
    const y = d.taggedYear ?? Number(fallbackIso.slice(0, 4));
    const m = d.taggedMonth ?? Number(fallbackIso.slice(5, 7));

    return {
      assignedDoId: d.assignedDoId,
      doName: emp ? emp.fullName || emp.email : "Unassigned",
      productName: d.insuranceTypeId ? (typeMap.get(d.insuranceTypeId) ?? "Other") : "Other",
      taggedAmount: tagged,
      commissionAmount: comm,
      year: y,
      month: m,
    };
  });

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

  const kpis = reviewRows
    .filter((r) => r.overallScore != null)
    .map((r) => ({
      profileId: r.profileId,
      score: Number(r.overallScore),
    }));

  return (
    <PayrollCommissionReportClient
      defaultYear={defaultYear}
      defaultMonth={defaultMonth}
      employees={empRows.map((e) => ({ value: e.id, label: e.fullName || e.email }))}
      deals={serializedDeals}
      payrolls={serializedPayrolls}
      kpis={kpis}
    />
  );
}
