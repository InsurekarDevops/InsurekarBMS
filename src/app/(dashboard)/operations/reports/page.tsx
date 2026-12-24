import { asc, desc, eq, isNull } from "drizzle-orm";
import Decimal from "decimal.js";
import { db } from "@/db";
import {
  clients,
  dealInstallments,
  dealStages,
  deals,
  expenseCategories,
  expenses,
  hrmsPayrollRuns,
  insuranceCompanies,
  insuranceTypes,
  leadSources,
  payrollRuns,
  payslips,
  profiles,
  receivables,
  reimbursements,
  teams,
  travelExcessPayments,
  userTargets,
} from "@/db/schema";
import { assertOperationsOrAbove } from "@/lib/rbac";
import { mergePayrollPeriodRows } from "@/lib/payroll";
import { toDateInput } from "@/lib/format";
import { todayInKarachi } from "@/lib/notifications";
import { projectPaidInstallmentSlices } from "@/lib/installments";
import { OpsReportsClient } from "@/components/operations/OpsReportsClient";

export const dynamic = "force-dynamic";

export default async function OperationsReportsPage() {
  const session = await assertOperationsOrAbove();
  const canViewPayrollCost = session.role === "admin" || session.role === "management";

  const todayIso = todayInKarachi();
  const defaultYear = Number(todayIso.slice(0, 4));
  const defaultMonth = Number(todayIso.slice(5, 7));

  const [
    dealRows,
    stageRows,
    clientRows,
    companyRows,
    typeRows,
    sourceRows,
    profileRows,
    teamRows,
    receivableRows,
    targetRows,
    payrollRows,
    reimbursementRows,
    excessRows,
    expenseRows,
    installmentRows,
  ] = await Promise.all([
    db
      .select({
        id: deals.id,
        dealNumber: deals.dealNumber,
        policyMode: deals.policyMode,
        createdAt: deals.createdAt,
        dealDate: deals.dealDate,
        policyStartDate: deals.policyStartDate,
        paymentReceiveDate: deals.paymentReceiveDate,
        taggedMonth: deals.taggedMonth,
        taggedYear: deals.taggedYear,
        notes: deals.notes,
        assignedDoId: deals.assignedDoId,
        teamId: deals.teamId,
        clientId: deals.clientId,
        insuranceTypeId: deals.insuranceTypeId,
        insuranceCompanyId: deals.insuranceCompanyId,
        sourceId: deals.sourceId,
        stageId: deals.stageId,
        netPremium: deals.netPremium,
        grossPremium: deals.grossPremium,
        taggedPremium: deals.taggedPremium,
        commissionPercentage: deals.commissionPercentage,
        commissionBeforeTax: deals.commissionBeforeTax,
        commissionTax: deals.commissionTax,
        commissionAfterTax: deals.commissionAfterTax,
        loading: deals.loading,
        marketingBeforeTax: deals.marketingBeforeTax,
        marketingTax: deals.marketingTax,
        marketingAfterTax: deals.marketingAfterTax,
        b2bCommission: deals.b2bCommission,
      })
      .from(deals)
      .where(isNull(deals.deletedAt))
      .orderBy(desc(deals.createdAt)),
    db
      .select({ id: dealStages.id, isWon: dealStages.isWon, isLost: dealStages.isLost })
      .from(dealStages),
    db
      .select({ id: clients.id, companyName: clients.companyName, fullName: clients.fullName })
      .from(clients),
    db.select({ id: insuranceCompanies.id, name: insuranceCompanies.name }).from(insuranceCompanies),
    db.select({ id: insuranceTypes.id, name: insuranceTypes.name }).from(insuranceTypes),
    db.select({ id: leadSources.id, name: leadSources.name }).from(leadSources),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        teamId: profiles.teamId,
        yearlyTarget: profiles.yearlyTarget,
        yearlyTargetYear: profiles.yearlyTargetYear,
      })
      .from(profiles)
      .orderBy(asc(profiles.fullName)),
    db.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name)),
    db
      .select({
        dealId: receivables.dealId,
        paidAmount: receivables.paidAmount,
        excludedFromReceivable: receivables.excludedFromReceivable,
      })
      .from(receivables),
    db
      .select({
        userId: userTargets.userId,
        periodMonth: userTargets.periodMonth,
        targetAmount: userTargets.targetAmount,
      })
      .from(userTargets),
    Promise.all([
      db
        .select({
          profileId: payrollRuns.profileId,
          periodMonth: payrollRuns.periodMonth,
          periodYear: payrollRuns.periodYear,
          netSalary: payrollRuns.netSalary,
        })
        .from(payrollRuns),
      db
        .select({
          profileId: payslips.profileId,
          periodMonth: hrmsPayrollRuns.month,
          periodYear: hrmsPayrollRuns.year,
          netSalary: payslips.netPay,
        })
        .from(payslips)
        .innerJoin(hrmsPayrollRuns, eq(payslips.runId, hrmsPayrollRuns.id)),
    ]).then(([legacy, hrms]) => mergePayrollPeriodRows(legacy, hrms)),
    db
      .select({
        requestCode: reimbursements.requestCode,
        employeeId: reimbursements.employeeId,
        expenseDate: reimbursements.expenseDate,
        amount: reimbursements.amount,
        status: reimbursements.status,
      })
      .from(reimbursements)
      .orderBy(desc(reimbursements.expenseDate)),
    db
      .select({
        id: travelExcessPayments.id,
        dealId: travelExcessPayments.dealId,
        clientId: travelExcessPayments.clientId,
        excessAmount: travelExcessPayments.excessAmount,
        disposition: travelExcessPayments.disposition,
        consumedByDealId: travelExcessPayments.consumedByDealId,
        notes: travelExcessPayments.notes,
        createdAt: travelExcessPayments.createdAt,
      })
      .from(travelExcessPayments)
      .orderBy(desc(travelExcessPayments.createdAt)),
    db
      .select({
        expenseCode: expenses.expenseCode,
        expenseDate: expenses.expenseDate,
        categoryName: expenseCategories.name,
        vendor: expenses.vendor,
        amount: expenses.amount,
        taxAmount: expenses.taxAmount,
      })
      .from(expenses)
      .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
      .orderBy(desc(expenses.expenseDate)),
    db
      .select({
        id: dealInstallments.id,
        dealId: dealInstallments.dealId,
        installmentNumber: dealInstallments.installmentNumber,
        amount: dealInstallments.amount,
        grossPremium: dealInstallments.grossPremium,
        netPremium: dealInstallments.netPremium,
        paidAmount: dealInstallments.paidAmount,
        paymentStatus: dealInstallments.paymentStatus,
        paidDate: dealInstallments.paidDate,
        taggedMonth: dealInstallments.taggedMonth,
        taggedYear: dealInstallments.taggedYear,
      })
      .from(dealInstallments),
  ]);

  const stageMap = new Map(stageRows.map((s) => [s.id, s]));
  const clientMap = new Map(clientRows.map((c) => [c.id, c.companyName || c.fullName || "—"]));
  const companyMap = new Map(companyRows.map((c) => [c.id, c.name]));
  const typeMap = new Map(typeRows.map((t) => [t.id, t.name]));
  const sourceMap = new Map(sourceRows.map((s) => [s.id, s.name]));
  const profileMap = new Map(profileRows.map((p) => [p.id, p.fullName || p.email]));
  const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));
  const recMap = new Map(
    receivableRows
      .filter((r) => Boolean(r.dealId))
      .map((r) => [r.dealId as string, r]),
  );
  const instByDeal = new Map<string, (typeof installmentRows)[number][]>();
  for (const inst of installmentRows) {
    const list = instByDeal.get(inst.dealId) ?? [];
    list.push(inst);
    instByDeal.set(inst.dealId, list);
  }

  const scaleVal = (val: string | number | null | undefined, ratio: Decimal) =>
    new Decimal(val ?? 0).times(ratio).toFixed(2);

  const opsDeals = dealRows.flatMap((d) => {
    const st = d.stageId ? stageMap.get(d.stageId) : null;
    const rec = recMap.get(d.id);
    const insurerName = d.insuranceCompanyId
      ? (companyMap.get(d.insuranceCompanyId) ?? "Unassigned")
      : "Unassigned";
    const base = {
      id: d.id,
      dealNumber: d.dealNumber,
      createdAt: d.createdAt.toISOString(),
      dealDate: toDateInput(d.dealDate) || null,
      policyStartDate: toDateInput(d.policyStartDate) || null,
      paymentReceiveDate:
        d.taggedYear && d.taggedMonth
          ? `${d.taggedYear}-${String(d.taggedMonth).padStart(2, "0")}-01`
          : toDateInput(d.paymentReceiveDate) || null,
      notes: d.notes,
      assignedDoId: d.assignedDoId,
      doName: d.assignedDoId ? (profileMap.get(d.assignedDoId) ?? "—") : "—",
      teamId: d.teamId,
      teamName: d.teamId ? (teamMap.get(d.teamId) ?? "—") : "—",
      clientName: d.clientId ? (clientMap.get(d.clientId) ?? "—") : "—",
      productName: d.insuranceTypeId ? (typeMap.get(d.insuranceTypeId) ?? "—") : "—",
      insurerName,
      insurerType: d.policyMode === "takaful" ? "Takaful" : "Conventional",
      sourceName: d.sourceId ? (sourceMap.get(d.sourceId) ?? "—") : "—",
      isWon: Boolean(st?.isWon),
      isLost: Boolean(st?.isLost),
      netPremium: String(d.netPremium ?? "0"),
      grossPremium: String(d.grossPremium ?? "0"),
      taggedPremium: String(d.taggedPremium ?? "0"),
      amountReceived: String(rec?.paidAmount ?? "0"),
      paymentDestination: rec?.excludedFromReceivable ? "insurance_company" : "company",
      commissionPercentage: String(d.commissionPercentage ?? "0"),
      commissionBeforeTax: String(d.commissionBeforeTax ?? "0"),
      commissionTax: String(d.commissionTax ?? "0"),
      commissionAfterTax: String(d.commissionAfterTax ?? "0"),
      loading: String(d.loading ?? "0"),
      marketingBeforeTax: String(d.marketingBeforeTax ?? "0"),
      marketingTax: String(d.marketingTax ?? "0"),
      marketingAfterTax: String(d.marketingAfterTax ?? "0"),
      b2bCommission: String(d.b2bCommission ?? "0"),
    };

    const dealInsts = instByDeal.get(d.id) ?? [];
    if (dealInsts.length === 0) return [base];

    const slices = projectPaidInstallmentSlices(dealInsts);
    if (slices.length === 0) {
      return [
        {
          ...base,
          taggedPremium: "0",
          amountReceived: "0",
          commissionBeforeTax: "0",
          commissionTax: "0",
          commissionAfterTax: "0",
          loading: "0",
          marketingBeforeTax: "0",
          marketingTax: "0",
          marketingAfterTax: "0",
          b2bCommission: "0",
        },
      ];
    }

    return slices.map((slice) => ({
      ...base,
      id: `${d.id}:${slice.installment.id}`,
      dealNumber: `${d.dealNumber} (${slice.label})`,
      paymentReceiveDate: slice.effectiveDateIso || base.paymentReceiveDate,
      grossPremium: scaleVal(d.grossPremium, slice.ratio),
      netPremium: scaleVal(d.netPremium, slice.ratio),
      taggedPremium: scaleVal(d.taggedPremium, slice.ratio),
      amountReceived: slice.collected.toFixed(2),
      commissionBeforeTax: scaleVal(d.commissionBeforeTax, slice.ratio),
      commissionTax: scaleVal(d.commissionTax, slice.ratio),
      commissionAfterTax: scaleVal(d.commissionAfterTax, slice.ratio),
      loading: scaleVal(d.loading, slice.ratio),
      marketingBeforeTax: scaleVal(d.marketingBeforeTax, slice.ratio),
      marketingTax: scaleVal(d.marketingTax, slice.ratio),
      marketingAfterTax: scaleVal(d.marketingAfterTax, slice.ratio),
      b2bCommission: scaleVal(d.b2bCommission, slice.ratio),
    }));
  });

  return (
    <OpsReportsClient
      defaultYear={defaultYear}
      defaultMonth={defaultMonth}
      canViewPayrollCost={canViewPayrollCost}
      deals={opsDeals}
      employees={profileRows.map((p) => ({
        id: p.id,
        employeeCode: p.id.slice(0, 8).toUpperCase(),
        fullName: p.fullName || p.email,
        teamId: p.teamId,
        teamName: p.teamId ? (teamMap.get(p.teamId) ?? "—") : "—",
        yearlyTarget: p.yearlyTarget ? String(p.yearlyTarget) : null,
        yearlyTargetYear: p.yearlyTargetYear,
      }))}
      teams={teamRows.map((t) => ({ value: t.id, label: t.name }))}
      targets={targetRows.map((t) => ({
        userId: t.userId,
        periodMonth: String(t.periodMonth),
        targetAmount: String(t.targetAmount),
      }))}
      payrolls={
        canViewPayrollCost
          ? payrollRows.map((p) => ({
              profileId: p.profileId,
              month: p.periodMonth,
              year: p.periodYear,
              netSalary: String(p.netSalary),
            }))
          : []
      }
      reimbursements={reimbursementRows.map((r) => ({
        requestCode: r.requestCode ?? "—",
        employeeName: r.employeeId ? (profileMap.get(r.employeeId) ?? "—") : "—",
        profileId: r.employeeId,
        date: toDateInput(r.expenseDate) || todayIso,
        amount: String(r.amount),
        status: r.status,
      }))}
      expenses={expenseRows.map((e) => ({
        expenseCode: e.expenseCode ?? "—",
        date: toDateInput(e.expenseDate) || todayIso,
        category: e.categoryName ?? "Uncategorized",
        vendor: e.vendor ?? "—",
        amount: String(e.amount ?? "0"),
        taxAmount: String(e.taxAmount ?? "0"),
      }))}
      excessPayments={excessRows.map((x) => {
        const dl = dealRows.find((d) => d.id === x.dealId);
        const cId = x.clientId ?? dl?.clientId ?? null;
        const status =
          x.disposition === "add_to_loading"
            ? "Added to Loading"
            : x.consumedByDealId
              ? "Adjusted"
              : "Available";
        return {
          id: x.id,
          dealNumber: dl?.dealNumber ?? "—",
          clientName: cId ? (clientMap.get(cId) ?? "—") : "—",
          doName: dl?.assignedDoId ? (profileMap.get(dl.assignedDoId) ?? "—") : "—",
          excessAmount: String(x.excessAmount),
          disposition:
            x.disposition === "add_to_loading"
              ? "Add in Loading"
              : "Carry forward in next posting",
          status,
          notes: x.notes || "—",
          date: toDateInput(x.createdAt) || todayIso,
        };
      })}
    />
  );
}
