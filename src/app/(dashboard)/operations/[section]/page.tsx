import { redirect } from "next/navigation";
import {
  getClientOptions,
  getCommissionPayablesList,
  getDispatchList,
  getExpenseCategories,
  getEmployeePerformanceList,
  getExpensesList,
  getOperationsOverviewCounts,
  getRefundExtras,
  getRefundsList,
  getReimbursementsList,
  getReimbursementCategories,
  getUnderwritingList,
} from "@/db/queries/operations.queries";
import {
  assertOperationsOrAbove,
  assertPermission,
  getPermissionLevels,
  getServerVisibilityScope,
  requireSession,
} from "@/lib/rbac";
import { levelAllows } from "@/lib/permissions";
import { DispatchClient } from "@/components/operations/DispatchClient";
import { ExpensesClient } from "@/components/operations/ExpensesClient";
import { RefundsClient } from "@/components/operations/RefundsClient";
import { ReimbursementsClient } from "@/components/operations/ReimbursementsClient";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { fmtDate, fmtPKR } from "@/lib/format";

export const dynamic = "force-dynamic";

const SECTION_TITLES: Record<string, string> = {
  underwriting: "Underwriting Requests",
  commissions: "Commission Disbursements",
  performance: "Employee Performance",
  expenses: "Operating Expenses",
  reimbursements: "Staff Reimbursements",
  dispatch: "Policy Dispatch Records",
  refunds: "Refunds & Cancellations",
  reports: "Operations Reports",
};

const MGMT_ONLY = new Set(["commissions", "performance", "expenses", "reports"]);

export default async function OperationsSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;

  try {
    if (MGMT_ONLY.has(section)) {
      await assertOperationsOrAbove();
    } else if (section === "refunds") {
      await assertPermission("refunds.view", "view");
    } else if (section === "dispatch") {
      await assertPermission("operations.dispatch", "view");
    } else {
      await requireSession();
    }
  } catch {
    redirect("/dashboard");
  }

  const scope = await getServerVisibilityScope();
  const title = SECTION_TITLES[section] ?? "Operations";

  if (section === "underwriting") {
    const rows = await getUnderwritingList(scope);
    return (
      <OpsShell title={title} subtitle={`${rows.length} underwriting requests.`}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Request #</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Class / Product</TableHead>
              <TableHead>Request Date</TableHead>
              <TableHead className="text-right">Est. Premium</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold">{r.requestNo ?? r.id.slice(0, 8)}</TableCell>
                <TableCell>{r.clientName ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">
                  {r.product ?? r.insuranceClass}
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtDate(r.requestDate)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(r.estimatedPremium ?? 0))}
                </TableCell>
                <TableCell>
                  <StatusBadge status={r.status} />
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={6} />}
          </TableBody>
        </Table>
      </OpsShell>
    );
  }

  if (section === "expenses") {
    const [rows, categories, levels] = await Promise.all([
      getExpensesList(),
      getExpenseCategories(),
      getPermissionLevels(["operations.expenses"]),
    ]);
    const level = levels["operations.expenses"] ?? "none";

    return (
      <ExpensesClient
        initialExpenses={rows}
        categories={categories}
        canAdd={levelAllows(level, "add")}
        canExport={levelAllows(level, "view")}
        role={scope.role}
      />
    );
  }

  if (section === "reimbursements") {
    const [rows, categories] = await Promise.all([
      getReimbursementsList(scope),
      getReimbursementCategories(),
    ]);
    return (
      <div className="px-5 py-4 w-full min-w-0 space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {rows.length} reimbursement claims. Employees submit bills; Admin and
            Management review, approve and settle.
          </p>
        </div>
        <ReimbursementsClient
          rows={rows}
          categories={categories}
          profileId={scope.profileId}
          canReview={scope.role === "admin" || scope.role === "management"}
          canDelete={scope.role === "admin"}
        />
      </div>
    );
  }

  if (section === "dispatch") {
    const [rows, clientRows, levels] = await Promise.all([
      getDispatchList(),
      getClientOptions(),
      getPermissionLevels(["operations.dispatch"]),
    ]);
    const level = levels["operations.dispatch"] ?? "none";

    return (
      <DispatchClient
        initialRecords={rows}
        clientOptions={clientRows.map((client) => ({
          value: client.id,
          label: client.companyName || client.fullName || "Unnamed client",
          sublabel: client.companyName ? (client.fullName ?? undefined) : undefined,
        }))}
        permissions={{
          add: levelAllows(level, "add"),
          edit: levelAllows(level, "edit"),
          remove: levelAllows(level, "delete"),
        }}
      />
    );
  }

  if (section === "refunds") {
    const rows = await getRefundsList(scope);
    const { remarks, documents } = await getRefundExtras(rows.map((row) => row.id));
    const levels = await getPermissionLevels([
      "refunds.add",
      "refunds.edit",
      "refunds.status",
      "refunds.import",
      "refunds.remarks",
      "refunds.export",
    ]);
    const isManager = scope.role === "admin" || scope.role === "management";

    return (
      <RefundsClient
        initialRefunds={rows.map((row) => ({
          id: row.id,
          srNo: row.srNo ?? null,
          name: row.name,
          policyNo: row.policyNo,
          agentName: row.agentName ?? null,
          doName: row.doName ?? null,
          premium: row.premium,
          refunded: row.refunded,
          refundProcessDate: row.refundProcessDate ?? null,
          status: row.status,
          remarks: remarks.get(row.id) ?? "",
          documents: documents.filter((doc) => doc.refundId === row.id),
        }))}
        permissions={{
          add: levelAllows(levels["refunds.add"] ?? "none", "add"),
          edit: levelAllows(levels["refunds.edit"] ?? "none", "edit"),
          status: levelAllows(levels["refunds.status"] ?? "none", "edit"),
          import: levelAllows(levels["refunds.import"] ?? "none", "add"),
          remarks: levelAllows(levels["refunds.remarks"] ?? "none", "view"),
          export: levelAllows(levels["refunds.export"] ?? "none", "view"),
          remove: isManager,
        }}
      />
    );
  }

  if (section === "commissions") {
    const rows = await getCommissionPayablesList();
    return (
      <OpsShell title={title} subtitle={`${rows.length} commission payables.`}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Payee</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Due Date</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold">{r.payeeName ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">{r.description ?? "—"}</TableCell>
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
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={6} />}
          </TableBody>
        </Table>
      </OpsShell>
    );
  }

  if (section === "performance") {
    const rows = await getEmployeePerformanceList();
    return (
      <OpsShell title={title} subtitle={`${rows.length} staff members.`}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Employee</TableHead>
              <TableHead>Email</TableHead>
              <TableHead className="text-right">Deals</TableHead>
              <TableHead className="text-right">Gross Premium</TableHead>
              <TableHead className="text-right">Tagged Premium</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-semibold">{r.fullName}</TableCell>
                <TableCell className="text-muted-foreground">{r.email}</TableCell>
                <TableCell className="text-right tabular-nums">{r.dealCount}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {fmtPKR(Number(r.grossSum))}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(r.taggedSum))}
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={5} />}
          </TableBody>
        </Table>
      </OpsShell>
    );
  }

  const summary = await getOperationsOverviewCounts();
  return (
    <OpsShell title={title} subtitle="Consolidated operations metrics from PostgreSQL.">
      <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
        <div>
          Underwriting Requests: <span className="font-semibold">{summary.underwritingCount}</span>
        </div>
        <div>
          Refunds: <span className="font-semibold">{summary.refundCount}</span>
        </div>
        <div>
          Dispatch Records: <span className="font-semibold">{summary.dispatchCount}</span>
        </div>
      </div>
    </OpsShell>
  );
}

function OpsShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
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
