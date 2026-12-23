import { redirect } from "next/navigation";
import Decimal from "decimal.js";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  dealInstallments,
  expenses,
  payables,
  payments,
  receivables,
  taxRecords,
} from "@/db/schema";
import { assertAccountsOrAbove } from "@/lib/rbac";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtPKR } from "@/lib/format";
import { AccountsDashboardCharts } from "@/components/accounts/AccountsDashboardCharts";

export const dynamic = "force-dynamic";

export default async function AccountsDashboardPage() {
  try {
    await assertAccountsOrAbove();
  } catch {
    redirect("/dashboard");
  }

  // Aggregate in Postgres instead of pulling every accounting row into Node.
  // The old version also capped installments at 500, which silently understated
  // the collected/pending cards once a book grew past 500 instalments.
  const [
    installmentTotals,
    receivableTotals,
    payableTotals,
    paymentTotals,
    taxTotals,
    expenseTotals,
  ] = await Promise.all([
    db
      .select({
        paid: sql<string>`coalesce(sum(case when coalesce(${dealInstallments.paidAmount}, 0) > 0 then least(${dealInstallments.paidAmount}, ${dealInstallments.amount}) when ${dealInstallments.paymentStatus} = 'paid' then ${dealInstallments.amount} else 0 end), 0)::text`,
        pending: sql<string>`coalesce(sum(greatest(${dealInstallments.amount} - (case when coalesce(${dealInstallments.paidAmount}, 0) > 0 then least(${dealInstallments.paidAmount}, ${dealInstallments.amount}) when ${dealInstallments.paymentStatus} = 'paid' then ${dealInstallments.amount} else 0 end), 0)), 0)::text`,
      })
      .from(dealInstallments),
    db
      .select({
        total: sql<string>`coalesce(sum(${receivables.totalAmount}), 0)::text`,
        outstanding: sql<string>`coalesce(sum(${receivables.outstandingAmount}), 0)::text`,
      })
      .from(receivables)
      .where(eq(receivables.excludedFromReceivable, false)),
    db
      .select({
        total: sql<string>`coalesce(sum(${payables.originalAmount}), 0)::text`,
        outstanding: sql<string>`coalesce(sum(${payables.outstandingAmount}), 0)::text`,
      })
      .from(payables),
    db
      .select({ total: sql<string>`coalesce(sum(${payments.amount}), 0)::text` })
      .from(payments)
      .innerJoin(receivables, eq(payments.receivableId, receivables.id))
      .where(eq(receivables.excludedFromReceivable, false)),
    db
      .select({ total: sql<string>`coalesce(sum(${taxRecords.amount}), 0)::text` })
      .from(taxRecords),
    db.select({ total: sql<string>`coalesce(sum(${expenses.amount}), 0)::text` }).from(expenses),
  ]);

  const paidInstallments = new Decimal(installmentTotals[0]?.paid ?? "0");
  const pendingInstallments = new Decimal(installmentTotals[0]?.pending ?? "0");
  const totalReceivable = new Decimal(receivableTotals[0]?.total ?? "0");
  const outstandingReceivable = new Decimal(receivableTotals[0]?.outstanding ?? "0");
  const totalCollections = new Decimal(paymentTotals[0]?.total ?? "0");
  const totalPayables = new Decimal(payableTotals[0]?.total ?? "0");
  const outstandingPayables = new Decimal(payableTotals[0]?.outstanding ?? "0");
  const totalTax = new Decimal(taxTotals[0]?.total ?? "0");
  const totalExpenses = new Decimal(expenseTotals[0]?.total ?? "0");

  const cards = [
    { label: "Total Premium Receivable", value: fmtPKR(Number(totalReceivable.toFixed(2))) },
    { label: "Outstanding Receivables", value: fmtPKR(Number(outstandingReceivable.toFixed(2))) },
    { label: "Total Collections", value: fmtPKR(Number(totalCollections.toFixed(2))) },
    { label: "Total Payables", value: fmtPKR(Number(totalPayables.toFixed(2))) },
    { label: "Outstanding Payables", value: fmtPKR(Number(outstandingPayables.toFixed(2))) },
    { label: "Total Tax Records", value: fmtPKR(Number(totalTax.toFixed(2))) },
    { label: "Collected Installments", value: fmtPKR(Number(paidInstallments.toFixed(2))) },
    { label: "Pending Installments", value: fmtPKR(Number(pendingInstallments.toFixed(2))) },
    { label: "Total Expenses", value: fmtPKR(Number(totalExpenses.toFixed(2))) },
  ];

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Accounts Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Receivables, payables, tax, installments, and collection overview.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs uppercase text-muted-foreground">{c.label}</CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-semibold tabular-nums">{c.value}</CardContent>
          </Card>
        ))}
      </div>

      <AccountsDashboardCharts
        totalReceivable={Number(totalReceivable.toFixed(2))}
        outstandingReceivable={Number(outstandingReceivable.toFixed(2))}
        totalCollections={Number(totalCollections.toFixed(2))}
        totalPayables={Number(totalPayables.toFixed(2))}
        outstandingPayables={Number(outstandingPayables.toFixed(2))}
        totalTax={Number(totalTax.toFixed(2))}
        paidInstallments={Number(paidInstallments.toFixed(2))}
        pendingInstallments={Number(pendingInstallments.toFixed(2))}
        totalExpenses={Number(totalExpenses.toFixed(2))}
      />
    </div>
  );
}
