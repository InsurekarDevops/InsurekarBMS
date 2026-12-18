import { redirect } from "next/navigation";
import Decimal from "decimal.js";
import { db } from "@/db";
import { dealStages, deals, insuranceCompanies } from "@/db/schema";
import { getDealPlanRatios } from "@/db/queries/deals.queries";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IncomeCharts } from "@/components/operations/IncomeCharts";
import { fmtPKR } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function IncomePage() {
  try {
    await assertManagementOrAdmin();
  } catch {
    redirect("/dashboard");
  }

  const [dealRows, stages, companies] = await Promise.all([
    db.select().from(deals),
    db.select().from(dealStages),
    db.select().from(insuranceCompanies),
  ]);
  const planRatios = await getDealPlanRatios(dealRows.map((d) => d.id));
  const collectedRatio = (deal: (typeof dealRows)[number]) =>
    planRatios.get(deal.id) ?? new Decimal(1);
  const taggedOf = (deal: (typeof dealRows)[number]) =>
    new Decimal(deal.taggedPremium || 0).times(collectedRatio(deal));
  const incomeOf = (deal: (typeof dealRows)[number]) =>
    new Decimal(deal.totalIncome || 0).times(collectedRatio(deal));

  const wonSet = new Set(stages.filter((s) => s.isWon).map((s) => s.id));
  const lostSet = new Set(stages.filter((s) => s.isLost).map((s) => s.id));
  const activeDeals = dealRows.filter(
    (d) => !d.deletedAt && !(d.stageId && lostSet.has(d.stageId)),
  );
  const wonDeals = activeDeals.filter((d) => d.stageId && wonSet.has(d.stageId));
  const pendingDeals = activeDeals.filter(
    (d) => !(d.stageId && wonSet.has(d.stageId)),
  );

  let totalActivePremium = new Decimal(0);
  for (const d of activeDeals) {
    totalActivePremium = totalActivePremium.plus(new Decimal(d.grossPremium || 0));
  }

  let pendingCommission = new Decimal(0);
  for (const d of pendingDeals) {
    pendingCommission = pendingCommission.plus(new Decimal(d.totalIncome || 0));
  }

  let totalGross = new Decimal(0);
  let totalNet = new Decimal(0);
  let totalTagged = new Decimal(0);
  let totalIncome = new Decimal(0);

  for (const d of wonDeals) {
    totalGross = totalGross.plus(new Decimal(d.grossPremium || 0));
    totalNet = totalNet.plus(new Decimal(d.netPremium || 0));
    totalTagged = totalTagged.plus(taggedOf(d));
    totalIncome = totalIncome.plus(incomeOf(d));
  }

  const byCompany = companies
    .map((c) => {
      const cDeals = wonDeals.filter((d) => d.insuranceCompanyId === c.id);
      const gross = cDeals.reduce(
        (acc, d) => acc.plus(new Decimal(d.grossPremium || 0)),
        new Decimal(0),
      );
      const tagged = cDeals.reduce(
        (acc, d) => acc.plus(taggedOf(d)),
        new Decimal(0),
      );
      return {
        id: c.id,
        name: c.name,
        count: cDeals.length,
        gross: gross.toFixed(2),
        tagged: tagged.toFixed(2),
      };
    })
    .filter((x) => x.count > 0);

  const monthlyMap = new Map<string, Decimal>();
  for (const d of wonDeals) {
    const dt = new Date(d.createdAt);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    monthlyMap.set(
      key,
      (monthlyMap.get(key) ?? new Decimal(0)).plus(incomeOf(d)),
    );
  }
  const monthlyRevenue = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12)
    .map(([name, val]) => ({ name, value: Number(val.toFixed(2)) }));

  const companyIncome = companies
    .map((c) => {
      const inc = wonDeals
        .filter((d) => d.insuranceCompanyId === c.id)
        .reduce(
          (acc, d) => acc.plus(incomeOf(d)),
          new Decimal(0),
        );
      return { name: c.name, value: Number(inc.toFixed(2)) };
    })
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value);

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Income Analytics
        </h1>
        <p className="text-sm text-muted-foreground">
          Management &amp; Admin executive revenue summary across{" "}
          {wonDeals.length} won deals.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Total Premium (Excl. Lost)
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {fmtPKR(Number(totalActivePremium.toFixed(2)))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Commission Earned
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {fmtPKR(Number(totalIncome.toFixed(2)))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Pending Commission (Est.)
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {fmtPKR(Number(pendingCommission.toFixed(2)))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Active Deals (Excl. Lost)
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {activeDeals.length}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Won Gross Premium
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {fmtPKR(Number(totalGross.toFixed(2)))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Won Net Premium
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {fmtPKR(Number(totalNet.toFixed(2)))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Won Tagged Business
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {fmtPKR(Number(totalTagged.toFixed(2)))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Brokerage Income
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold tabular-nums">
            {fmtPKR(Number(totalIncome.toFixed(2)))}
          </CardContent>
        </Card>
      </div>

      <IncomeCharts
        monthlyRevenue={monthlyRevenue}
        companyIncome={companyIncome}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Won Business by Insurer</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Insurance Company</th>
                <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Won Deals</th>
                <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gross Premium</th>
                <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tagged Business</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {byCompany.map((row) => (
                <tr key={row.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">{row.name}</td>
                  <td className="px-4 py-3 text-right">{row.count}</td>
                  <td className="px-4 py-3 text-right">
                    {fmtPKR(Number(row.gross))}
                  </td>
                  <td className="px-4 py-3 text-right font-medium">
                    {fmtPKR(Number(row.tagged))}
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
