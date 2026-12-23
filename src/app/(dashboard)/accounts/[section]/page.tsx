import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  getAccountsSummaryReport,
  getExpenseLedger,
  getInstallmentsList,
  getInvoiceApprovalQueue,
  getInvoiceDealOptions,
  getInvoicesList,
  getPayablesList,
  getPaymentsList,
  getReceivablesList,
  getSalesLedgerList,
  getTaxRecordsList,
} from "@/db/queries/accounts.queries";
import {
  assertAccountsOrAbove,
  assertPermission,
  getPermissionLevel,
  getServerVisibilityScopeForAccountsSections as getServerVisibilityScope,
} from "@/lib/rbac";
import { levelAllows } from "@/lib/permissions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { TablePagination } from "@/components/shared/TablePagination";
import { InvoiceApprovalsClient } from "@/components/accounts/InvoiceApprovalsClient";
import { NewInvoiceButton } from "@/components/accounts/NewInvoiceButton";
import { RecordReceivablePaymentButton } from "@/components/accounts/RecordReceivablePaymentButton";
import { RecordPayablePaymentButton } from "@/components/accounts/RecordPayablePaymentButton";
import { RecordTaxPaymentButton } from "@/components/accounts/RecordTaxPaymentButton";
import { NewPayableButton } from "@/components/accounts/NewPayableButton";
import { fmtDate, fmtPKR } from "@/lib/format";
import { parsePagination } from "@/lib/pagination";

export const dynamic = "force-dynamic";

const SECTION_TITLES: Record<string, string> = {
  receivables: "Accounts Receivable",
  payables: "Accounts Payable",
  sales: "Sales Ledger",
  tax: "Tax & WHT Records",
  b2b: "B2B Commission Ledger",
  installments: "Deal Installments",
  invoices: "Invoices & Debit Notes",
  approvals: "Invoice Approvals",
  payments: "Payment Receipts",
  expenses: "Expense Ledger",
  reports: "Finance Reports",
};

/** Company-wide ledgers without a team/DO column stay Management-only. */
const MGMT_ONLY = new Set(["payables", "sales", "tax", "b2b", "expenses", "reports", "approvals"]);

const SECTION_PERMS: Record<string, string> = {
  receivables: "accounts.receivables",
  payables: "accounts.payables",
  sales: "accounts.sales",
  tax: "accounts.taxes",
  b2b: "accounts.b2b",
  installments: "accounts.installments",
  invoices: "operations.invoice_issue",
  approvals: "operations.invoice_issue",
  payments: "operations.payments",
  expenses: "accounts.payables",
  reports: "accounts.dashboard",
};

export default async function AccountsSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section } = await params;
  const { page, pageSize } = parsePagination(await searchParams);
  const pageQuery = { page, pageSize };

  if (!SECTION_PERMS[section] || !SECTION_TITLES[section]) {
    notFound();
  }

  let role = "do";
  try {
    if (MGMT_ONLY.has(section)) {
      await assertAccountsOrAbove();
    }
    const session = await assertPermission(SECTION_PERMS[section]);
    role = session.role;
  } catch {
    redirect("/dashboard");
  }

  const scope = await getServerVisibilityScope();
  const title = SECTION_TITLES[section];

  if (section === "receivables") {
    const { items: rows, total } = await getReceivablesList(scope, pageQuery);
    const canRecordPayment = levelAllows(
      await getPermissionLevel("operations.payments"),
      "add",
    );
    return (
      <AccountsShell title={title} subtitle={`${total} receivables tracked.`}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Receivable #</TableHead>
              <TableHead>Deal #</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Due Date</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Outstanding</TableHead>
              <TableHead>Status</TableHead>
              {canRecordPayment && <TableHead className="text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold">{r.receivableNumber}</TableCell>
                <TableCell>
                  <DealLink dealId={r.dealId} dealNumber={r.dealNumber} />
                </TableCell>
                <TableCell>
                  <ClientLink clientId={r.clientId} name={r.clientName} />
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtDate(r.firstDueDate)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(r.totalAmount))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(r.paidAmount))}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {fmtPKR(Number(r.outstandingAmount))}
                </TableCell>
                <TableCell>
                  <StatusBadge status={r.status} />
                </TableCell>
                {canRecordPayment && (
                  <TableCell className="text-right">
                    {r.status !== "paid" && r.status !== "cancelled" && (
                      <RecordReceivablePaymentButton
                        receivableId={r.id}
                        receivableNumber={r.receivableNumber}
                        outstanding={String(r.outstandingAmount)}
                      />
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={canRecordPayment ? 9 : 8} />}
          </TableBody>
        </Table>
        <TablePagination total={total} page={page} pageSize={pageSize} />
      </AccountsShell>
    );
  }

  if (section === "invoices") {
    const { items: rows, total } = await getInvoicesList(scope, pageQuery);
    const dealOptions =
      role === "admin" || role === "management" ? await getInvoiceDealOptions() : [];
    return (
      <AccountsShell
        title={title}
        subtitle={`${total} invoices issued.`}
        actions={
          role === "admin" || role === "management" ? (
            <NewInvoiceButton
              deals={dealOptions.map((deal) => ({
                id: deal.id,
                dealNumber: deal.dealNumber,
                clientName: deal.clientName,
                clientFullName: deal.clientFullName,
              }))}
            />
          ) : null
        }
      >
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Invoice #</TableHead>
              <TableHead>Deal #</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Issue Date</TableHead>
              <TableHead>Due Date</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold">{r.invoiceNumber}</TableCell>
                <TableCell>
                  <DealLink dealId={r.dealId} dealNumber={r.dealNumber} />
                </TableCell>
                <TableCell>
                  <ClientLink clientId={r.clientId} name={r.clientName} />
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtDate(r.issueDate)}</TableCell>
                <TableCell className="text-muted-foreground">{fmtDate(r.dueDate)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {fmtPKR(Number(r.totalAmount))}
                </TableCell>
                <TableCell>
                  <StatusBadge status={r.status ?? "draft"} />
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={7} />}
          </TableBody>
        </Table>
        <TablePagination total={total} page={page} pageSize={pageSize} />
      </AccountsShell>
    );
  }

  if (section === "approvals") {
    const rows = await getInvoiceApprovalQueue();
    return (
      <div className="px-5 py-4 w-full min-w-0 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {rows.length} invoices in the approval queue.
          </p>
        </div>
        <InvoiceApprovalsClient
          initialInvoices={rows.map((r) => ({
            ...r,
            status: r.status ?? "draft",
          }))}
          canApprove={role === "admin" || role === "management"}
        />
      </div>
    );
  }

  if (section === "payments") {
    const { items: rows, total } = await getPaymentsList(scope, pageQuery);
    return (
      <AccountsShell title={title} subtitle={`${total} payment receipts recorded.`}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Receivable #</TableHead>
              <TableHead>Deal #</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead>Payment Date</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold">{r.receivableNumber}</TableCell>
                <TableCell>
                  <DealLink dealId={r.dealId} dealNumber={r.dealNumber} />
                </TableCell>
                <TableCell>
                  <ClientLink clientId={r.clientId} name={r.clientName} />
                </TableCell>
                <TableCell className="capitalize">{r.paymentMethod.replace(/_/g, " ")}</TableCell>
                <TableCell className="text-muted-foreground">
                  {r.transactionReference ?? "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtDate(r.paymentDate)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {fmtPKR(Number(r.amount))}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={7} />}
          </TableBody>
        </Table>
        <TablePagination total={total} page={page} pageSize={pageSize} />
      </AccountsShell>
    );
  }

  if (section === "payables" || section === "b2b") {
    const { items: rows, total } = await getPayablesList(
      section === "b2b" ? "b2b_commission" : undefined,
      pageQuery,
    );
    return (
      <AccountsShell
        title={title}
        subtitle={`${total} ledger entries.`}
        actions={section === "payables" ? <NewPayableButton /> : undefined}
      >
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Payee</TableHead>
              <TableHead>Deal #</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Due Date</TableHead>
              <TableHead className="text-right">Original</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold">
                  {r.payeeName ?? r.description ?? "—"}
                </TableCell>
                <TableCell>
                  <DealLink dealId={r.dealId} dealNumber={r.dealNumber} />
                </TableCell>
                <TableCell className="capitalize text-muted-foreground">
                  {r.category.replace(/_/g, " ")}
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtDate(r.dueDate)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(r.originalAmount))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(r.paidAmount))}
                </TableCell>
                <TableCell>
                  <StatusBadge status={r.status} />
                </TableCell>
                <TableCell className="text-right">
                  {r.status !== "paid" && r.status !== "cancelled" && (
                    <RecordPayablePaymentButton
                      payableId={r.id}
                      payeeLabel={r.payeeName ?? r.description ?? "Payable"}
                      outstanding={String(
                        r.outstandingAmount ??
                          Math.max(
                            0,
                            Number(r.originalAmount) - Number(r.paidAmount),
                          ),
                      )}
                    />
                  )}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={8} />}
          </TableBody>
        </Table>
        <TablePagination total={total} page={page} pageSize={pageSize} />
      </AccountsShell>
    );
  }

  if (section === "tax") {
    const { items: rows, total } = await getTaxRecordsList(pageQuery);
    return (
      <AccountsShell title={title} subtitle={`${total} tax records.`}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Tax Type</TableHead>
              <TableHead>Deal #</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Period</TableHead>
              <TableHead className="text-right">Base</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead className="text-right">Tax Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold uppercase">{r.taxType}</TableCell>
                <TableCell>
                  <DealLink dealId={r.dealId} dealNumber={r.dealNumber} />
                </TableCell>
                <TableCell className="capitalize text-muted-foreground">{r.sourceType}</TableCell>
                <TableCell className="text-muted-foreground">{fmtDate(r.periodDate)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(r.baseAmount))}
                </TableCell>
                <TableCell className="text-right tabular-nums">{r.rate}%</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {fmtPKR(Number(r.amount))}
                </TableCell>
                <TableCell>
                  <StatusBadge status={r.status} />
                </TableCell>
                <TableCell className="text-right">
                  {r.status !== "paid" && (
                    <RecordTaxPaymentButton
                      taxRecordId={r.id}
                      taxType={r.taxType}
                      outstanding={String(
                        Math.max(0, Number(r.amount) - Number(r.paidAmount)),
                      )}
                    />
                  )}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={9} />}
          </TableBody>
        </Table>
        <TablePagination total={total} page={page} pageSize={pageSize} />
      </AccountsShell>
    );
  }

  if (section === "sales") {
    const { items: rows, total } = await getSalesLedgerList(scope, pageQuery);
    return (
      <AccountsShell title={title} subtitle={`${total} deals in sales ledger.`}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Deal #</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Gross Premium</TableHead>
              <TableHead className="text-right">Net Premium</TableHead>
              <TableHead className="text-right">Commission (After Tax)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold">
                  <DealLink dealId={r.id} dealNumber={r.dealNumber} />
                </TableCell>
                <TableCell>
                  <ClientLink clientId={r.clientId} name={r.clientName} />
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtDate(r.createdAt)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(r.grossPremium))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(r.netPremium))}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {fmtPKR(Number(r.commissionAfterTax ?? 0))}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={6} />}
          </TableBody>
        </Table>
        <TablePagination total={total} page={page} pageSize={pageSize} />
      </AccountsShell>
    );
  }

  if (section === "expenses") {
    const { items: rows, total } = await getExpenseLedger(pageQuery);
    return (
      <AccountsShell title={title} subtitle={`${total} expense entries posted.`}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Code</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Vendor / Employee</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold">{r.expenseCode}</TableCell>
                <TableCell>{r.categoryName ?? "—"}</TableCell>
                <TableCell>{r.vendor ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{fmtDate(r.expenseDate)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {fmtPKR(Number(r.amount))}
                </TableCell>
                <TableCell>
                  {r.employeeExpenseId ? (
                    <Link
                      href="/hrms/expenses"
                      className="text-primary hover:underline text-xs font-medium"
                    >
                      Employee expense
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground">Company</span>
                  )}
                </TableCell>
                <TableCell>
                  <StatusBadge status={r.approvalStatus} />
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={7} />}
          </TableBody>
        </Table>
        <TablePagination total={total} page={page} pageSize={pageSize} />
      </AccountsShell>
    );
  }

  if (section === "reports") {
    const summary = await getAccountsSummaryReport();
    return (
      <div className="px-5 py-4 w-full min-w-0 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">Live PostgreSQL financial ledger summary.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">
                Receivables ({summary.receivables?.count ?? 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-semibold tabular-nums">
                {fmtPKR(Number(summary.receivables?.total ?? 0))}
              </div>
              <p className="text-xs text-muted-foreground">
                Outstanding: {fmtPKR(Number(summary.receivables?.outstanding ?? 0))}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">
                Payables ({summary.payables?.count ?? 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-semibold tabular-nums">
                {fmtPKR(Number(summary.payables?.total ?? 0))}
              </div>
              <p className="text-xs text-muted-foreground">
                Paid: {fmtPKR(Number(summary.payables?.paid ?? 0))}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">
                Tax / WHT ({summary.taxes?.count ?? 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-semibold tabular-nums">
                {fmtPKR(Number(summary.taxes?.total ?? 0))}
              </div>
              <p className="text-xs text-muted-foreground">
                Paid: {fmtPKR(Number(summary.taxes?.paid ?? 0))}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">
                Expenses ({summary.expenses?.count ?? 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              <div className="text-2xl font-semibold tabular-nums">
                {fmtPKR(Number(summary.expenses?.total ?? 0))}
              </div>
              <p className="text-xs text-muted-foreground">Posted expense ledger</p>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const { items: rows, total } = await getInstallmentsList(scope, pageQuery);
  return (
    <AccountsShell title={title} subtitle={`${total} installment schedules tracked.`}>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>#</TableHead>
            <TableHead>Deal #</TableHead>
            <TableHead>Client</TableHead>
            <TableHead>Label</TableHead>
            <TableHead>Due Date</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead className="text-right">Paid</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-semibold">{r.installmentNumber}</TableCell>
              <TableCell>
                <DealLink dealId={r.dealId} dealNumber={r.dealNumber} />
              </TableCell>
              <TableCell>
                <ClientLink clientId={r.clientId} name={r.clientName} />
              </TableCell>
              <TableCell>{r.label ?? "Installment"}</TableCell>
              <TableCell className="text-muted-foreground">{fmtDate(r.dueDate)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {fmtPKR(Number(r.grossPremium || r.amount))}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {fmtPKR(Number(r.paidAmount))}
              </TableCell>
              <TableCell>
                <StatusBadge status={r.paymentStatus} />
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && <EmptyRow colSpan={8} />}
        </TableBody>
      </Table>
      <TablePagination total={total} page={page} pageSize={pageSize} />
    </AccountsShell>
  );
}

function DealLink({ dealId, dealNumber }: { dealId: string | null; dealNumber: string | null }) {
  if (!dealId) return <span className="text-muted-foreground">—</span>;
  return (
    <Link href={`/deals/${dealId}`} className="text-primary hover:underline font-medium">
      {dealNumber ?? "Open deal"}
    </Link>
  );
}

function ClientLink({ clientId, name }: { clientId: string | null; name: string | null }) {
  if (!clientId) return <span>{name ?? "—"}</span>;
  return (
    <Link href={`/clients/${clientId}`} className="hover:underline">
      {name ?? "Client"}
    </Link>
  );
}

function AccountsShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {actions}
      </div>
      <Card>
        <CardContent className="p-0">{children}</CardContent>
      </Card>
    </div>
  );
}

function EmptyRow({ colSpan }: { colSpan: number }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={colSpan} className="text-center py-10 text-muted-foreground">
        No records found.
      </TableCell>
    </TableRow>
  );
}
