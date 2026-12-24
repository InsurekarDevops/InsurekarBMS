"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Receipt, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/shared/EmptyState";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { Field } from "@/components/shared/Field";
import { fmtDate, fmtPKR } from "@/lib/format";
import {
  advanceCompanyExpenseStatusAction,
  createCompanyExpenseAction,
} from "@/actions/expenses.actions";

import { todayInKarachi } from "@/lib/notifications";
export interface ExpenseRow {
  id: string;
  expenseCode: string;
  vendor: string | null;
  expenseDate: string;
  amount: string;
  taxAmount: string;
  approvalStatus: string;
}

export interface ExpenseCategoryOption {
  id: string;
  name: string;
  parentId: string | null;
}

const PAYMENT_METHODS = ["Cash", "Bank Transfer", "Cheque", "Credit Card"];

export function ExpensesClient({
  initialExpenses,
  categories,
  canAdd,
  canExport,
  role = "do",
}: {
  initialExpenses: ExpenseRow[];
  categories: ExpenseCategoryOption[];
  canAdd: boolean;
  canExport: boolean;
  role?: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  const isAdminOrMgmt = role === "admin" || role === "management";
  const isTeamLeadOrAbove = isAdminOrMgmt || role === "team_lead";
  const isAccountsOrAbove = isAdminOrMgmt || role === "accounts";

  async function handleStatusAction(id: string, action: "approve" | "reject" | "mark_paid") {
    setBusyId(id);
    const res = await advanceCompanyExpenseStatusAction({ id, action });
    setBusyId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(
      action === "mark_paid"
        ? "Expense marked as paid."
        : action === "reject"
          ? "Expense rejected."
          : "Expense approved.",
    );
    router.refresh();
  }

  const [form, setForm] = useState({
    categoryId: "",
    subcategoryId: "",
    amount: "",
    taxAmount: "",
    vendor: "",
    invoiceNumber: "",
    paymentMethod: "",
    paymentDate: "",
    expenseDate: todayInKarachi(),
    remarks: "",
  });

  const parents = useMemo(() => categories.filter((item) => !item.parentId), [categories]);
  const children = useMemo(
    () => categories.filter((item) => item.parentId && item.parentId === form.categoryId),
    [categories, form.categoryId],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return initialExpenses;
    return initialExpenses.filter(
      (row) =>
        row.expenseCode.toLowerCase().includes(term) ||
        (row.vendor ?? "").toLowerCase().includes(term),
    );
  }, [initialExpenses, search]);

  const total = initialExpenses.reduce(
    (sum, row) => sum + Number(row.amount || 0) + Number(row.taxAmount || 0),
    0,
  );

  const submit = () => {
    startTransition(async () => {
      const result = await createCompanyExpenseAction({
        categoryId: form.categoryId,
        subcategoryId: form.subcategoryId || null,
        amount: form.amount,
        taxAmount: form.taxAmount || "0",
        vendor: form.vendor || null,
        invoiceNumber: form.invoiceNumber || null,
        paymentMethod: form.paymentMethod || null,
        paymentDate: form.paymentDate || null,
        expenseDate: form.expenseDate,
        remarks: form.remarks || null,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`Expense ${result.data?.expenseCode ?? ""} recorded.`);
      setOpen(false);
      setForm({
        categoryId: "",
        subcategoryId: "",
        amount: "",
        taxAmount: "",
        vendor: "",
        invoiceNumber: "",
        paymentMethod: "",
        paymentDate: "",
        expenseDate: todayInKarachi(),
        remarks: "",
      });
      router.refresh();
    });
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Operating Expenses</h1>
          <p className="text-sm text-muted-foreground">
            {initialExpenses.length} entries · {fmtPKR(total)} including tax.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport && (
            <TableExportButton
              title="Operating Expenses"
              filename="operating-expenses"
              dateKey="expenseDate"
              columns={[
                { key: "expenseCode", header: "Code" },
                { key: "vendor", header: "Vendor" },
                { key: "expenseDate", header: "Date" },
                { key: "amount", header: "Amount" },
                { key: "taxAmount", header: "Tax" },
                { key: "status", header: "Status" },
              ]}
              rows={filtered.map((row) => ({
                expenseCode: row.expenseCode,
                vendor: row.vendor ?? "",
                expenseDate: row.expenseDate,
                amount: Number(row.amount || 0),
                taxAmount: Number(row.taxAmount || 0),
                status: row.approvalStatus,
              }))}
            />
          )}
          {canAdd && (
            <Button className="gap-2" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Add Expense
            </Button>
          )}
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search code or vendor..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-9"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="font-semibold">Code</TableHead>
                <TableHead className="font-semibold">Vendor</TableHead>
                <TableHead className="font-semibold">Date</TableHead>
                <TableHead className="text-right font-semibold">Amount</TableHead>
                <TableHead className="text-right font-semibold">Tax</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="text-right font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => {
                const canApprove =
                  (row.approvalStatus === "pending" && isTeamLeadOrAbove) ||
                  (row.approvalStatus === "team_lead_approved" && isAdminOrMgmt);
                const canMarkPaid = row.approvalStatus === "approved" && isAccountsOrAbove;
                const canReject =
                  isTeamLeadOrAbove &&
                  row.approvalStatus !== "paid" &&
                  row.approvalStatus !== "rejected";
                return (
                <TableRow key={row.id}>
                  <TableCell className="font-semibold">{row.expenseCode}</TableCell>
                  <TableCell>{row.vendor ?? "—"}</TableCell>
                  <TableCell className="tabular-nums">{fmtDate(row.expenseDate)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {fmtPKR(Number(row.amount))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {fmtPKR(Number(row.taxAmount))}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={row.approvalStatus} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {canApprove && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === row.id}
                          onClick={() => handleStatusAction(row.id, "approve")}
                        >
                          Approve
                        </Button>
                      )}
                      {canMarkPaid && (
                        <Button
                          size="sm"
                          disabled={busyId === row.id}
                          onClick={() => handleStatusAction(row.id, "mark_paid")}
                        >
                          Mark Paid
                        </Button>
                      )}
                      {canReject && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-600"
                          disabled={busyId === row.id}
                          onClick={() => handleStatusAction(row.id, "reject")}
                        >
                          Reject
                        </Button>
                      )}
                      {!canApprove && !canMarkPaid && !canReject && (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
                );
              })}
              {filtered.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={7} className="py-4">
                    <EmptyState
                      icon={Receipt}
                      title="No expenses recorded"
                      description={
                        initialExpenses.length === 0
                          ? "Record the first operating expense to start the ledger."
                          : "No expenses match the current search."
                      }
                    />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add Operating Expense</DialogTitle>
            <DialogDescription>
              Employee advances and reimbursements are recorded through HRMS instead.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Category" required>
              <SearchableSelect
                options={parents.map((item) => ({ value: item.id, label: item.name }))}
                value={form.categoryId}
                onValueChange={(value) =>
                  setForm({ ...form, categoryId: value, subcategoryId: "" })
                }
                placeholder="Select category"
                searchPlaceholder="Search categories..."
              />
            </Field>
            <Field label="Subcategory">
              <SearchableSelect
                options={children.map((item) => ({ value: item.id, label: item.name }))}
                value={form.subcategoryId}
                onValueChange={(value) => setForm({ ...form, subcategoryId: value })}
                placeholder={form.categoryId ? "Select subcategory" : "Select category first"}
                searchPlaceholder="Search subcategories..."
                disabled={children.length === 0}
              />
            </Field>
            <Field label="Amount" required>
              <Input
                inputMode="decimal"
                value={form.amount}
                onChange={(event) => setForm({ ...form, amount: event.target.value })}
              />
            </Field>
            <Field label="Tax Amount">
              <Input
                inputMode="decimal"
                value={form.taxAmount}
                onChange={(event) => setForm({ ...form, taxAmount: event.target.value })}
              />
            </Field>
            <Field label="Vendor">
              <Input
                value={form.vendor}
                onChange={(event) => setForm({ ...form, vendor: event.target.value })}
              />
            </Field>
            <Field label="Invoice #">
              <Input
                value={form.invoiceNumber}
                onChange={(event) => setForm({ ...form, invoiceNumber: event.target.value })}
              />
            </Field>
            <Field label="Expense Date" required>
              <Input
                type="date"
                value={form.expenseDate}
                onChange={(event) => setForm({ ...form, expenseDate: event.target.value })}
              />
            </Field>
            <Field label="Payment Date">
              <Input
                type="date"
                value={form.paymentDate}
                onChange={(event) => setForm({ ...form, paymentDate: event.target.value })}
              />
            </Field>
            <Field label="Payment Method">
              <SearchableSelect
                options={PAYMENT_METHODS.map((method) => ({ value: method, label: method }))}
                value={form.paymentMethod}
                onValueChange={(value) => setForm({ ...form, paymentMethod: value })}
                placeholder="Select method"
                searchPlaceholder="Search methods..."
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Remarks">
                <Textarea
                  rows={2}
                  value={form.remarks}
                  onChange={(event) => setForm({ ...form, remarks: event.target.value })}
                  className="resize-none"
                />
              </Field>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={isPending}>
              {isPending ? "Saving..." : "Save Expense"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
