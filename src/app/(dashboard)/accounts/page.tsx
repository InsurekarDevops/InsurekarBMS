import Link from "next/link";
import { redirect } from "next/navigation";
import Decimal from "decimal.js";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import {
  dealInstallments,
  expenses,
  payables,
  payments,
  receivables,
  taxRecords,
} from "@/db/schema";
import { assertManagementOrAdmin } from "@/lib/rbac";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtPKR } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AccountsDashboardPage() {
  try {
    await assertManagementOrAdmin();
  } catch {
    redirect("/dashboard");
  }

  const [installments, rcvRows, payRows, paymentRows, taxRows, expenseRows] = await Promise.all([
    db.select().from(dealInstallments).orderBy(desc(dealInstallments.createdAt)).limit(500),
    db.select().from(receivables),
    db.select().from(payables),
    db.select().from(payments),
    db.select().from(taxRecords),
    db.select().from(expenses),
  ]);

  let paidInstallments = new Decimal(0);
  let pendingInstallments = new Decimal(0);
  for (const inst of installments) {
    if (inst.paymentStatus === "paid") {
      paidInstallments = paidInstallments.plus(new Decimal(inst.paidAmount || inst.amount || 0));
    } else {
      pendingInstallments = pendingInstallments.plus(
        new Decimal(inst.amount || inst.grossPremium || 0),
      );
    }
  }

  const totalReceivable = rcvRows.reduce(
    (a, r) => a.plus(new Decimal(r.totalAmount || 0)),
    new Decimal(0),
  );
  const outstandingReceivable = rcvRows.reduce(
    (a, r) => a.plus(new Decimal(r.outstandingAmount || 0)),
    new Decimal(0),
  );
  const totalCollections = paymentRows.reduce(
    (a, p) => a.plus(new Decimal(p.amount || 0)),
    new Decimal(0),
  );
  const totalPayables = payRows.reduce(
    (a, p) => a.plus(new Decimal(p.originalAmount || 0)),
    new Decimal(0),
  );
  const outstandingPayables = payRows.reduce(
    (a, p) => a.plus(new Decimal(p.outstandingAmount || 0)),
    new Decimal(0),
  );
  const totalTax = taxRows.reduce((a, t) => a.plus(new Decimal(t.amount || 0)), new Decimal(0));
  const totalExpenses = expenseRows.reduce(
    (a, e) => a.plus(new Decimal(e.amount || 0)),
    new Decimal(0),
  );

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

  const navLinks = [
    { href: "/accounts/receivables", label: "Premium Receivables" },
    { href: "/accounts/payables", label: "Payables" },
    { href: "/accounts/sales", label: "Sales" },
    { href: "/accounts/tax", label: "Tax" },
    { href: "/accounts/b2b", label: "B2B Commission" },
    { href: "/accounts/installments", label: "Installments" },
    { href: "/accounts/invoices", label: "Invoices" },
    { href: "/accounts/approvals", label: "Invoice Approvals" },
    { href: "/accounts/payments", label: "Payments" },
    { href: "/accounts/expenses", label: "Expense Ledger" },
    { href: "/accounts/reports", label: "Finance Reports" },
  ];

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Accounts Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Receivables, payables, tax, installments, and collection overview.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {navLinks.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className="rounded-md border bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 transition-colors"
          >
            {n.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs uppercase text-muted-foreground">{c.label}</CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold tabular-nums">{c.value}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
