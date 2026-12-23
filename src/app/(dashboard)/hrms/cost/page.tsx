import { asc, eq, isNull } from "drizzle-orm";
import Decimal from "decimal.js";
import { db } from "@/db";
import {
  assets,
  dealStages,
  deals,
  exGratiaPayments,
  hrmsPayrollRuns,
  payrollRuns,
  payslips,
  profiles,
  reimbursements,
  teams,
} from "@/db/schema";
import { assertAccountsOrAbove } from "@/lib/rbac";
import { getDealPlanRatios } from "@/db/queries/deals.queries";
import { mergePayrollPeriodRows } from "@/lib/payroll";
import { fmtPKR } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TableExportButton } from "@/components/shared/TableExportButton";

export const dynamic = "force-dynamic";

export default async function HrmsEmployeeCostPage() {
  await assertAccountsOrAbove();

  const [empRows, teamRows, dealRows, stageRows, payrollRows, assetRows, reimbRows, exGratiaRows] =
    await Promise.all([
      db
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
          teamId: profiles.teamId,
        })
        .from(profiles)
        .orderBy(asc(profiles.fullName)),
      db.select({ id: teams.id, name: teams.name }).from(teams),
      db
        .select({
          id: deals.id,
          assignedDoId: deals.assignedDoId,
          stageId: deals.stageId,
          totalIncome: deals.totalIncome,
          b2bCommission: deals.b2bCommission,
        })
        .from(deals)
        .where(isNull(deals.deletedAt)),
      db.select({ id: dealStages.id, isLost: dealStages.isLost }).from(dealStages),
      Promise.all([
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
            profileId: payslips.profileId,
            periodYear: hrmsPayrollRuns.year,
            periodMonth: hrmsPayrollRuns.month,
            netSalary: payslips.netPay,
          })
          .from(payslips)
          .innerJoin(hrmsPayrollRuns, eq(payslips.runId, hrmsPayrollRuns.id)),
      ]).then(([legacy, hrms]) => mergePayrollPeriodRows(legacy, hrms)),
      db
        .select({ assignedTo: assets.assignedTo, purchaseCost: assets.purchaseCost })
        .from(assets),
      db
        .select({ employeeId: reimbursements.employeeId, amount: reimbursements.amount })
        .from(reimbursements),
      db
        .select({ employeeId: exGratiaPayments.employeeId, amount: exGratiaPayments.amount })
        .from(exGratiaPayments),
    ]);

  const teamMap = new Map(teamRows.map((t) => [t.id, t.name]));
  const lostSet = new Set(stageRows.filter((s) => s.isLost).map((s) => s.id));
  const planRatios = await getDealPlanRatios(dealRows.map((d) => d.id));

  const rows = empRows.map((emp) => {
    const empDeals = dealRows.filter(
      (d) => d.assignedDoId === emp.id && !(d.stageId && lostSet.has(d.stageId)),
    );
    const grossIncome = empDeals.reduce(
      (s, d) =>
        s.plus(
          new Decimal(d.totalIncome ?? 0).times(planRatios.get(d.id) ?? new Decimal(1)),
        ),
      new Decimal(0),
    );
    const commission = empDeals.reduce(
      (s, d) => s.plus(new Decimal(d.b2bCommission ?? 0)),
      new Decimal(0),
    );
    const salary = payrollRows
      .filter((p) => p.profileId === emp.id)
      .reduce((s, p) => s.plus(new Decimal(p.netSalary ?? 0)), new Decimal(0));
    const assetCost = assetRows
      .filter((a) => a.assignedTo === emp.id)
      .reduce((s, a) => s.plus(new Decimal(a.purchaseCost ?? 0)), new Decimal(0));
    const reimbursement = reimbRows
      .filter((r) => r.employeeId === emp.id)
      .reduce((s, r) => s.plus(new Decimal(r.amount ?? 0)), new Decimal(0));
    const exGratia = exGratiaRows
      .filter((e) => e.employeeId === emp.id)
      .reduce((s, e) => s.plus(new Decimal(e.amount ?? 0)), new Decimal(0));

    const netEmployeeIncome = grossIncome.minus(exGratia);
    const totalCost = salary.plus(commission).plus(assetCost).plus(reimbursement);
    const profitLoss = netEmployeeIncome.minus(totalCost);

    return {
      employeeName: emp.fullName || emp.email,
      team: emp.teamId ? (teamMap.get(emp.teamId) ?? "—") : "—",
      salary: salary.toNumber(),
      commission: commission.toNumber(),
      assetCost: assetCost.toNumber(),
      reimbursement: reimbursement.toNumber(),
      exGratia: exGratia.toNumber(),
      totalCost: totalCost.toNumber(),
      employeeIncome: netEmployeeIncome.toNumber(),
      profitLoss: profitLoss.toNumber(),
    };
  });

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Employee Cost &amp; P&amp;L</h1>
          <p className="text-sm text-muted-foreground">
            Per-employee salaries, commissions, assigned assets, reimbursements, Ex Gratia
            deductions, and net Profit &amp; Loss.
          </p>
        </div>
        <TableExportButton
          title="Employee Cost & Profit/Loss"
          filename="hrms-employee-cost-pnl"
          columns={[
            { header: "Employee", key: "employeeName", width: 22 },
            { header: "Team / Branch", key: "team", width: 16 },
            { header: "Salaries", key: "salary", width: 14 },
            { header: "Commissions", key: "commission", width: 14 },
            { header: "Assets Cost", key: "assetCost", width: 14 },
            { header: "Reimbursements", key: "reimbursement", width: 15 },
            { header: "Ex Gratia", key: "exGratia", width: 14 },
            { header: "Total Cost", key: "totalCost", width: 14 },
            { header: "Net Income", key: "employeeIncome", width: 14 },
            { header: "Profit / Loss", key: "profitLoss", width: 15 },
          ]}
          rows={rows}
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Employee Cost &amp; Profit / Loss ({rows.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0 max-h-[65vh] overflow-auto">
          <table className="w-full text-xs min-w-[1100px]">
            <thead className="sticky top-0 z-20 bg-muted border-b uppercase text-muted-foreground">
              <tr>
                <th className="p-3 text-left">Employee</th>
                <th className="p-3 text-left">Team</th>
                <th className="p-3 text-right">Salaries</th>
                <th className="p-3 text-right">Commissions</th>
                <th className="p-3 text-right">Assets Cost</th>
                <th className="p-3 text-right">Reimbursements</th>
                <th className="p-3 text-right">Ex Gratia</th>
                <th className="p-3 text-right">Total Cost</th>
                <th className="p-3 text-right">Net Income</th>
                <th className="p-3 text-right">Profit / Loss</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.employeeName} className="hover:bg-muted/30">
                  <td className="p-3 font-medium whitespace-nowrap">{r.employeeName}</td>
                  <td className="p-3 whitespace-nowrap text-muted-foreground">{r.team}</td>
                  <td className="p-3 text-right tabular-nums">{fmtPKR(r.salary)}</td>
                  <td className="p-3 text-right tabular-nums">{fmtPKR(r.commission)}</td>
                  <td className="p-3 text-right tabular-nums">{fmtPKR(r.assetCost)}</td>
                  <td className="p-3 text-right tabular-nums">{fmtPKR(r.reimbursement)}</td>
                  <td className="p-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                    {r.exGratia > 0 ? `-${fmtPKR(r.exGratia)}` : fmtPKR(0)}
                  </td>
                  <td className="p-3 text-right tabular-nums font-medium">{fmtPKR(r.totalCost)}</td>
                  <td className="p-3 text-right tabular-nums font-medium">
                    {fmtPKR(r.employeeIncome)}
                  </td>
                  <td
                    className={`p-3 text-right tabular-nums font-semibold ${
                      r.profitLoss >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {fmtPKR(r.profitLoss)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
