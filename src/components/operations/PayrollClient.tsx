"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  CreditCard,
  FileText,
  Pencil,
  Play,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import {
  addSalaryAdvanceAction,
  approvePayrollRunAction,
  generateMonthlyPayrollAction,
  markPayrollPaidAction,
  updateEmployeeSalaryProfileAction,
  updatePayrollRunAction,
} from "@/actions/payroll.actions";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { exportToBrandedPdf } from "@/lib/export-utils";
import { fmtPKR } from "@/lib/format";

export interface PayrollEmployee {
  id: string;
  fullName: string;
  email: string;
  designation: string | null;
  department: string | null;
  monthlySalary: string;
  defaultAllowances: string;
  defaultDeductions: string;
  salaryTaxPercentage: string;
  bankName: string | null;
  accountTitle: string | null;
  iban: string | null;
}

export interface PayrollRunItem {
  id: string;
  profileId: string;
  employeeName: string;
  designation: string | null;
  bankName: string | null;
  iban: string | null;
  periodYear: number;
  periodMonth: number;
  grossSalary: string;
  allowances: string;
  bonuses: string;
  commissionAmount: string;
  reimbursementAmount: string;
  taxAmount: string;
  deductions: string;
  advanceDeduction: string;
  netSalary: string;
  status: string;
  paymentMode: string | null;
  transactionReference: string | null;
  notes: string | null;
}

export interface SalaryAdvanceItem {
  id: string;
  profileId: string;
  employeeName: string;
  amount: string;
  monthlyDeduction: string;
  remainingBalance: string;
  status: string;
  reason: string | null;
  issuedDate: string;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function PayrollClient({
  employees,
  runs,
  advances,
}: {
  employees: PayrollEmployee[];
  runs: PayrollRunItem[];
  advances: SalaryAdvanceItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const now = new Date();
  const [year, setYear] = useState(String(now.getFullYear()));
  const [month, setMonth] = useState(String(now.getMonth() + 1));

  // Edit Run Modal
  const [editingRun, setEditingRun] = useState<PayrollRunItem | null>(null);
  const [runForm, setRunForm] = useState({
    grossSalary: "0",
    allowances: "0",
    bonuses: "0",
    commissionAmount: "0",
    reimbursementAmount: "0",
    taxAmount: "0",
    deductions: "0",
    advanceDeduction: "0",
    notes: "",
  });

  // Mark Paid Modal
  const [payingRun, setPayingRun] = useState<PayrollRunItem | null>(null);
  const [payMode, setPayMode] = useState("IBFT");
  const [payRef, setPayRef] = useState("");

  // Edit Employee Salary Modal
  const [editingEmp, setEditingEmp] = useState<PayrollEmployee | null>(null);
  const [empForm, setEmpForm] = useState({
    monthlySalary: "0",
    defaultAllowances: "0",
    defaultDeductions: "0",
    salaryTaxPercentage: "0",
    bankName: "",
    accountTitle: "",
    iban: "",
    revisionReason: "",
  });

  // New Advance Modal
  const [advOpen, setAdvOpen] = useState(false);
  const [advProfileId, setAdvProfileId] = useState("");
  const [advAmount, setAdvAmount] = useState("");
  const [advMonthly, setAdvMonthly] = useState("");
  const [advReason, setAdvReason] = useState("");

  const filteredRuns = useMemo(
    () =>
      runs.filter(
        (r) =>
          String(r.periodYear) === year && String(r.periodMonth) === month,
      ),
    [runs, year, month],
  );

  const totalNet = filteredRuns.reduce(
    (acc, r) => acc + Number(r.netSalary || 0),
    0,
  );

  const handleGenerate = () => {
    startTransition(async () => {
      const res = await generateMonthlyPayrollAction({
        periodYear: Number(year),
        periodMonth: Number(month),
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Generated ${res.data?.createdCount ?? 0} payroll record(s) for ${MONTHS[Number(month) - 1]} ${year}.`,
      );
      router.refresh();
    });
  };

  const handlePayslipPdf = (r: PayrollRunItem) => {
    void exportToBrandedPdf({
      filename: `Payslip-${r.employeeName.replace(/\s+/g, "_")}-${r.periodYear}-${String(r.periodMonth).padStart(2, "0")}.pdf`,
      title: `Employee Payslip — ${MONTHS[r.periodMonth - 1]} ${r.periodYear}`,
      subtitle: r.status.toUpperCase(),
      orientation: "portrait",
      summaryPairs: [
        { label: "Employee", value: r.employeeName },
        { label: "Designation", value: r.designation || "—" },
        { label: "Bank / IBAN", value: `${r.bankName || "—"} · ${r.iban || "—"}` },
        { label: "Gross Salary", value: fmtPKR(Number(r.grossSalary)) },
        { label: "Allowances", value: fmtPKR(Number(r.allowances)) },
        { label: "Bonuses", value: fmtPKR(Number(r.bonuses)) },
        { label: "Commission", value: fmtPKR(Number(r.commissionAmount)) },
        { label: "Reimbursements", value: fmtPKR(Number(r.reimbursementAmount)) },
        { label: "Income Tax", value: `- ${fmtPKR(Number(r.taxAmount))}` },
        { label: "Deductions", value: `- ${fmtPKR(Number(r.deductions))}` },
        { label: "Advance Deduction", value: `- ${fmtPKR(Number(r.advanceDeduction))}` },
        { label: "Net Payable Salary", value: fmtPKR(Number(r.netSalary)) },
      ],
    });
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Employee Salary &amp; Payroll Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Admin &amp; Management payroll runs, salary setup, advances, and bank transfer exports.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <TableExportButton
            title={`Payroll ${MONTHS[Number(month) - 1]} ${year}`}
            filename={`payroll-${year}-${month}`}
            columns={[
              { header: "Employee", key: "employeeName", width: 22 },
              { header: "Bank", key: "bankName", width: 18 },
              { header: "IBAN", key: "iban", width: 26 },
              { header: "Gross", key: "grossSalary", width: 14 },
              { header: "Allowances", key: "allowances", width: 14 },
              { header: "Bonuses", key: "bonuses", width: 14 },
              { header: "Tax", key: "taxAmount", width: 14 },
              { header: "Deductions", key: "deductions", width: 14 },
              { header: "Advance", key: "advanceDeduction", width: 14 },
              { header: "Net Salary", key: "netSalary", width: 16 },
              { header: "Status", key: "status", width: 12 },
            ]}
            rows={filteredRuns.map((r) => ({
              employeeName: r.employeeName,
              bankName: r.bankName || "—",
              iban: r.iban || "—",
              grossSalary: Number(r.grossSalary),
              allowances: Number(r.allowances),
              bonuses: Number(r.bonuses),
              taxAmount: Number(r.taxAmount),
              deductions: Number(r.deductions),
              advanceDeduction: Number(r.advanceDeduction),
              netSalary: Number(r.netSalary),
              status: r.status,
            }))}
          />
          <Button size="sm" disabled={isPending} onClick={handleGenerate}>
            <Play className="h-3.5 w-3.5 mr-1.5" />
            Generate Payroll
          </Button>
        </div>
      </div>

      <Tabs defaultValue="runs" className="space-y-4">
        <TabsList>
          <TabsTrigger value="runs">Monthly Payroll Runs</TabsTrigger>
          <TabsTrigger value="setup">Employee Salary &amp; Bank Setup</TabsTrigger>
          <TabsTrigger value="advances">Advances &amp; Loans</TabsTrigger>
        </TabsList>

        <TabsContent value="runs" className="space-y-4">
          <Card>
            <CardContent className="p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-36">
                  <SearchableSelect
                    value={year}
                    onValueChange={setYear}
                    options={[2024, 2025, 2026, 2027, 2028].map((y) => ({
                      value: String(y),
                      label: String(y),
                    }))}
                  />
                </div>
                <div className="w-44">
                  <SearchableSelect
                    value={month}
                    onValueChange={setMonth}
                    options={MONTHS.map((m, i) => ({
                      value: String(i + 1),
                      label: m,
                    }))}
                  />
                </div>
              </div>
              <div className="text-sm font-semibold tabular-nums">
                Total Net Payroll: {fmtPKR(totalNet)} ({filteredRuns.length} staff)
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Employee</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gross</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Allow./Bonus</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tax/Ded./Adv</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Net Salary</th>
                    <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRuns.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-muted-foreground">
                        No payroll runs for {MONTHS[Number(month) - 1]} {year}. Click &ldquo;Generate Payroll&rdquo; to create them.
                      </td>
                    </tr>
                  ) : (
                    filteredRuns.map((r) => {
                      const additions =
                        Number(r.allowances) +
                        Number(r.bonuses) +
                        Number(r.commissionAmount) +
                        Number(r.reimbursementAmount);
                      const subtractions =
                        Number(r.taxAmount) +
                        Number(r.deductions) +
                        Number(r.advanceDeduction);
                      return (
                        <tr key={r.id} className="border-b last:border-0">
                          <td className="p-3">
                            <div className="font-medium">{r.employeeName}</div>
                            <div className="text-xs text-muted-foreground">
                              {r.bankName || "No bank"} {r.iban ? `· ${r.iban}` : ""}
                            </div>
                          </td>
                          <td className="p-3 text-right tabular-nums">
                            {fmtPKR(Number(r.grossSalary))}
                          </td>
                          <td className="p-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                            +{fmtPKR(additions)}
                          </td>
                          <td className="p-3 text-right tabular-nums text-rose-700 dark:text-rose-400">
                            -{fmtPKR(subtractions)}
                          </td>
                          <td className="p-3 text-right font-semibold tabular-nums">
                            {fmtPKR(Number(r.netSalary))}
                          </td>
                          <td className="p-3">
                            <Badge
                              variant={
                                r.status === "paid"
                                  ? "default"
                                  : r.status === "approved"
                                    ? "secondary"
                                    : "outline"
                              }
                              className="capitalize"
                            >
                              {r.status}
                            </Badge>
                          </td>
                          <td className="p-3 text-right space-x-1 whitespace-nowrap">
                            {r.status !== "paid" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditingRun(r);
                                  setRunForm({
                                    grossSalary: r.grossSalary,
                                    allowances: r.allowances,
                                    bonuses: r.bonuses,
                                    commissionAmount: r.commissionAmount,
                                    reimbursementAmount: r.reimbursementAmount,
                                    taxAmount: r.taxAmount,
                                    deductions: r.deductions,
                                    advanceDeduction: r.advanceDeduction,
                                    notes: r.notes || "",
                                  });
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {r.status === "draft" || r.status === "pending" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isPending}
                                onClick={() =>
                                  startTransition(async () => {
                                    const res = await approvePayrollRunAction({
                                      runId: r.id,
                                    });
                                    if (res.error) toast.error(res.error);
                                    else {
                                      toast.success("Payroll approved");
                                      router.refresh();
                                    }
                                  })
                                }
                              >
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                Approve
                              </Button>
                            ) : r.status === "approved" ? (
                              <Button
                                size="sm"
                                onClick={() => {
                                  setPayingRun(r);
                                  setPayMode("IBFT");
                                  setPayRef("");
                                }}
                              >
                                <CreditCard className="h-3.5 w-3.5 mr-1" />
                                Mark Paid
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handlePayslipPdf(r)}
                            >
                              <FileText className="h-3.5 w-3.5 mr-1" />
                              Payslip
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="setup">
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Employee</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Base Salary</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Allowances</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Deductions</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tax %</th>
                    <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bank / IBAN</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((e) => (
                    <tr key={e.id} className="border-b last:border-0">
                      <td className="p-3">
                        <div className="font-medium">{e.fullName || e.email}</div>
                        <div className="text-xs text-muted-foreground">
                          {e.designation || "—"}
                        </div>
                      </td>
                      <td className="p-3 text-right tabular-nums">
                        {fmtPKR(Number(e.monthlySalary))}
                      </td>
                      <td className="p-3 text-right tabular-nums">
                        {fmtPKR(Number(e.defaultAllowances))}
                      </td>
                      <td className="p-3 text-right tabular-nums">
                        {fmtPKR(Number(e.defaultDeductions))}
                      </td>
                      <td className="p-3 text-right tabular-nums">
                        {e.salaryTaxPercentage}%
                      </td>
                      <td className="p-3">
                        {e.bankName || "—"} {e.iban ? `· ${e.iban}` : ""}
                      </td>
                      <td className="p-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingEmp(e);
                            setEmpForm({
                              monthlySalary: e.monthlySalary,
                              defaultAllowances: e.defaultAllowances,
                              defaultDeductions: e.defaultDeductions,
                              salaryTaxPercentage: e.salaryTaxPercentage,
                              bankName: e.bankName || "",
                              accountTitle: e.accountTitle || "",
                              iban: e.iban || "",
                              revisionReason: "",
                            });
                          }}
                        >
                          Edit Salary
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="advances" className="space-y-3">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setAdvOpen(true)}>
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Issue Salary Advance
            </Button>
          </div>
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 border-b">
                  <tr>
                    <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Employee</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total Amount</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Monthly Deduction</th>
                    <th className="text-right p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Remaining</th>
                    <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                    <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {advances.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-muted-foreground">
                        No salary advances recorded.
                      </td>
                    </tr>
                  ) : (
                    advances.map((a) => (
                      <tr key={a.id} className="border-b last:border-0">
                        <td className="p-3 font-medium">{a.employeeName}</td>
                        <td className="p-3 text-right tabular-nums">
                          {fmtPKR(Number(a.amount))}
                        </td>
                        <td className="p-3 text-right tabular-nums">
                          {fmtPKR(Number(a.monthlyDeduction))}
                        </td>
                        <td className="p-3 text-right tabular-nums">
                          {fmtPKR(Number(a.remainingBalance))}
                        </td>
                        <td className="p-3">
                          <Badge variant="secondary" className="capitalize">
                            {a.status}
                          </Badge>
                        </td>
                        <td className="p-3">{a.reason || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Run Dialog */}
      <Dialog open={Boolean(editingRun)} onOpenChange={(o) => !o && setEditingRun(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Payroll — {editingRun?.employeeName}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            {(
              [
                ["grossSalary", "Gross Salary"],
                ["allowances", "Allowances"],
                ["bonuses", "Bonuses"],
                ["commissionAmount", "Commission"],
                ["reimbursementAmount", "Reimbursements"],
                ["taxAmount", "Income Tax"],
                ["deductions", "Deductions"],
                ["advanceDeduction", "Advance Deduction"],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="space-y-1">
                <Label className="text-xs">{label}</Label>
                <Input
                  value={runForm[k]}
                  onChange={(e) => setRunForm({ ...runForm, [k]: e.target.value })}
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingRun(null)}>
              Cancel
            </Button>
            <Button
              disabled={isPending}
              onClick={() => {
                if (!editingRun) return;
                startTransition(async () => {
                  const res = await updatePayrollRunAction({
                    runId: editingRun.id,
                    ...runForm,
                  });
                  if (res.error) toast.error(res.error);
                  else {
                    toast.success("Payroll updated");
                    setEditingRun(null);
                    router.refresh();
                  }
                });
              }}
            >
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Mark Paid Dialog */}
      <Dialog open={Boolean(payingRun)} onOpenChange={(o) => !o && setPayingRun(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Mark Salary Paid — {payingRun?.employeeName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Payment Mode</Label>
              <Input value={payMode} onChange={(e) => setPayMode(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Transaction Reference</Label>
              <Input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="IBFT / Cheque Ref"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayingRun(null)}>
              Cancel
            </Button>
            <Button
              disabled={isPending}
              onClick={() => {
                if (!payingRun) return;
                startTransition(async () => {
                  const res = await markPayrollPaidAction({
                    runId: payingRun.id,
                    paymentMode: payMode,
                    transactionReference: payRef || null,
                  });
                  if (res.error) toast.error(res.error);
                  else {
                    toast.success("Marked paid & posted to Expenses");
                    setPayingRun(null);
                    router.refresh();
                  }
                });
              }}
            >
              Confirm Paid
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Employee Salary Dialog */}
      <Dialog open={Boolean(editingEmp)} onOpenChange={(o) => !o && setEditingEmp(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Salary &amp; Bank Setup — {editingEmp?.fullName}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            {(
              [
                ["monthlySalary", "Monthly Base Salary"],
                ["defaultAllowances", "Default Allowances"],
                ["defaultDeductions", "Default Deductions"],
                ["salaryTaxPercentage", "Tax %"],
                ["bankName", "Bank Name"],
                ["accountTitle", "Account Title"],
                ["iban", "IBAN"],
                ["revisionReason", "Revision Reason"],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="space-y-1">
                <Label className="text-xs">{label}</Label>
                <Input
                  value={empForm[k]}
                  onChange={(e) => setEmpForm({ ...empForm, [k]: e.target.value })}
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingEmp(null)}>
              Cancel
            </Button>
            <Button
              disabled={isPending}
              onClick={() => {
                if (!editingEmp) return;
                startTransition(async () => {
                  const res = await updateEmployeeSalaryProfileAction({
                    profileId: editingEmp.id,
                    ...empForm,
                  });
                  if (res.error) toast.error(res.error);
                  else {
                    toast.success("Employee salary profile updated");
                    setEditingEmp(null);
                    router.refresh();
                  }
                });
              }}
            >
              Save Profile
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Issue Advance Dialog */}
      <Dialog open={advOpen} onOpenChange={setAdvOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Issue Salary Advance</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Employee</Label>
              <SearchableSelect
                value={advProfileId}
                onValueChange={setAdvProfileId}
                options={employees.map((e) => ({
                  value: e.id,
                  label: e.fullName || e.email,
                }))}
                placeholder="Select employee..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Total Amount</Label>
                <Input value={advAmount} onChange={(e) => setAdvAmount(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Monthly Deduction</Label>
                <Input value={advMonthly} onChange={(e) => setAdvMonthly(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Reason</Label>
              <Input value={advReason} onChange={(e) => setAdvReason(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdvOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={isPending || !advProfileId}
              onClick={() =>
                startTransition(async () => {
                  const res = await addSalaryAdvanceAction({
                    profileId: advProfileId,
                    amount: advAmount,
                    monthlyDeduction: advMonthly,
                    reason: advReason || null,
                  });
                  if (res.error) toast.error(res.error);
                  else {
                    toast.success("Salary advance issued");
                    setAdvOpen(false);
                    setAdvProfileId("");
                    setAdvAmount("");
                    setAdvMonthly("");
                    setAdvReason("");
                    router.refresh();
                  }
                })
              }
            >
              Issue Advance
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
