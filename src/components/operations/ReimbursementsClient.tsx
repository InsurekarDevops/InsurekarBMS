"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { CheckCircle2, Eye, Plus, Receipt, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DateField } from "@/components/shared/DateField";
import { MoneyInput } from "@/components/shared/MoneyInput";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DocumentPreviewDialog } from "@/components/shared/DocumentPreviewDialog";
import { fmtDate, fmtPKR } from "@/lib/format";
import {
  createReimbursementAction,
  deleteReimbursementAction,
  markReimbursementPaidAction,
  reviewReimbursementAction,
} from "@/actions/reimbursements.actions";

export interface ReimbursementRow {
  id: string;
  requestCode: string;
  employeeName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  description: string;
  expenseDate: string;
  amount: string;
  status: string;
  attachmentUrl: string | null;
  remarks: string | null;
  rejectionReason: string | null;
}

const PAYMENT_METHODS = ["bank_transfer", "cash", "cheque", "ibft", "online", "other"] as const;

function labelize(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function ReimbursementsClient({
  rows,
  categories,
  profileId,
  canReview,
  canDelete,
}: {
  rows: ReimbursementRow[];
  categories: { id: string; name: string }[];
  profileId: string;
  canReview: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [createOpen, setCreateOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [categoryId, setCategoryId] = useState<string>("");
  const [remarks, setRemarks] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const [reviewing, setReviewing] = useState<ReimbursementRow | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ fileName: string; key: string } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");

  const [paying, setPaying] = useState<ReimbursementRow | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<string>("bank_transfer");
  const [paymentReference, setPaymentReference] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ReimbursementRow | null>(null);

  const canSubmit = useMemo(
    () => description.trim().length >= 5 && Number(amount) > 0,
    [description, amount],
  );

  const resetForm = () => {
    setDescription("");
    setAmount("");
    setExpenseDate(format(new Date(), "yyyy-MM-dd"));
    setCategoryId("");
    setRemarks("");
    setFile(null);
  };

  const submit = () => {
    if (!canSubmit) {
      toast.error("Description and amount are required.");
      return;
    }
    startTransition(async () => {
      let attachmentUrl: string | undefined;
      if (file) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("folder", "reimbursements");
        formData.append("entityId", profileId);
        formData.append("docType", "Reimbursement Bill");
        const response = await fetch("/api/r2/upload", { method: "POST", body: formData });
        const payload = (await response.json().catch(() => null)) as
          | { key?: string; error?: string }
          | null;
        if (!response.ok || !payload?.key) {
          toast.error(payload?.error ?? "Bill upload failed.");
          return;
        }
        attachmentUrl = payload.key;
      }

      const result = await createReimbursementAction({
        description,
        amount,
        expenseDate,
        categoryId: categoryId || undefined,
        remarks: remarks || undefined,
        attachmentUrl,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Reimbursement submitted.");
      setCreateOpen(false);
      resetForm();
      router.refresh();
    });
  };

  const submitReview = (decision: "approved" | "rejected") => {
    if (!reviewing) return;
    if (decision === "rejected" && !rejectionReason.trim()) {
      toast.error("A rejection reason is required.");
      return;
    }
    startTransition(async () => {
      const result = await reviewReimbursementAction({
        id: reviewing.id,
        decision,
        rejectionReason: decision === "rejected" ? rejectionReason.trim() : undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(decision === "approved" ? "Claim approved." : "Claim rejected.");
      setReviewing(null);
      setRejectionReason("");
      router.refresh();
    });
  };

  const submitPayment = () => {
    if (!paying) return;
    startTransition(async () => {
      const result = await markReimbursementPaidAction({
        id: paying.id,
        paymentMethod: paymentMethod || undefined,
        paymentReference: paymentReference || undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Claim marked paid.");
      setPaying(null);
      setPaymentReference("");
      router.refresh();
    });
  };

  const remove = async () => {
    if (!deleteTarget) return;
    const row = deleteTarget;
    const result = await deleteReimbursementAction({ id: row.id });
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Reimbursement deleted.");
    setDeleteTarget(null);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {canReview ? "All reimbursement claims." : "Your reimbursement claims."}
        </p>
        <Button
          onClick={() => {
            resetForm();
            setCreateOpen(true);
          }}
        >
          <Plus className="mr-1 h-4 w-4" />
          New Reimbursement
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Code</TableHead>
              <TableHead>Employee</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-mono text-xs">{row.requestCode}</TableCell>
                <TableCell>{row.employeeName ?? "—"}</TableCell>
                <TableCell>{row.categoryName ?? "—"}</TableCell>
                <TableCell className="max-w-[240px] truncate" title={row.description}>
                  {row.description}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {fmtDate(row.expenseDate)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtPKR(Number(row.amount))}
                </TableCell>
                <TableCell>
                  <StatusBadge status={row.status} />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    {row.attachmentUrl && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8"
                        onClick={() =>
                          setPreviewDoc({
                            fileName: row.attachmentUrl?.split("/").pop() || "Reimbursement Bill",
                            key: row.attachmentUrl!,
                          })
                        }
                      >
                        <Eye className="mr-1 h-3.5 w-3.5" />
                        Bill
                      </Button>
                    )}
                    {canReview && ["submitted", "under_review"].includes(row.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8"
                        onClick={() => {
                          setReviewing(row);
                          setRejectionReason("");
                        }}
                      >
                        Review
                      </Button>
                    )}
                    {canReview && row.status === "approved" && (
                      <Button
                        size="sm"
                        className="h-8"
                        onClick={() => {
                          setPaying(row);
                          setPaymentMethod("bank_transfer");
                          setPaymentReference("");
                        }}
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                        Mark Paid
                      </Button>
                    )}
                    {canDelete && row.status !== "paid" && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteTarget(row)}
                        disabled={isPending}
                        title="Delete claim"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  No reimbursement claims.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-muted-foreground" />
              Submit Reimbursement
            </DialogTitle>
            <DialogDescription>
              Attach the bill (PDF or image, up to 4.5 MB) for faster approval.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Category</Label>
              <Select
                value={categoryId || "none"}
                onValueChange={(value) => setCategoryId(value === "none" ? "" : value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Uncategorised</SelectItem>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Amount (PKR) <span className="text-destructive">*</span>
              </Label>
              <MoneyInput
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                showInWords={false}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Expense Date</Label>
              <DateField value={expenseDate} onChange={setExpenseDate} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Attachment</Label>
              <Input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">
                Description <span className="text-destructive">*</span>
              </Label>
              <Textarea
                rows={2}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Remarks</Label>
              <Textarea
                rows={2}
                value={remarks}
                onChange={(event) => setRemarks(event.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={isPending || !canSubmit}>
              {isPending ? "Submitting..." : "Submit"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(reviewing)}
        onOpenChange={(open) => {
          if (!open) {
            setReviewing(null);
            setRejectionReason("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Review Reimbursement</DialogTitle>
          </DialogHeader>
          {reviewing && (
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Code</span>
                <span className="font-mono text-xs">{reviewing.requestCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Employee</span>
                <span>{reviewing.employeeName ?? "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Amount</span>
                <span className="font-medium tabular-nums">
                  {fmtPKR(Number(reviewing.amount))}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Description</span>
                <p className="mt-0.5">{reviewing.description}</p>
              </div>
              {reviewing.remarks && (
                <div>
                  <span className="text-muted-foreground">Employee remarks</span>
                  <p className="mt-0.5">{reviewing.remarks}</p>
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs">Rejection reason (required to reject)</Label>
                <Textarea
                  rows={2}
                  value={rejectionReason}
                  onChange={(event) => setRejectionReason(event.target.value)}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewing(null)} disabled={isPending}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => submitReview("rejected")}
              disabled={isPending}
            >
              <XCircle className="mr-1 h-3.5 w-3.5" />
              Reject
            </Button>
            <Button onClick={() => submitReview("approved")} disabled={isPending}>
              <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
              Approve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(paying)}
        onOpenChange={(open) => {
          if (!open) {
            setPaying(null);
            setPaymentReference("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Mark Reimbursement Paid</DialogTitle>
            <DialogDescription>
              {paying
                ? `${paying.requestCode} · ${fmtPKR(Number(paying.amount))}`
                : undefined}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Payment Method</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((method) => (
                    <SelectItem key={method} value={method}>
                      {labelize(method)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Reference</Label>
              <Input
                value={paymentReference}
                onChange={(event) => setPaymentReference(event.target.value)}
                placeholder="Cheque / IBFT / voucher"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaying(null)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submitPayment} disabled={isPending}>
              {isPending ? "Saving..." : "Confirm Payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {rows.some((row) => row.status === "rejected" && row.rejectionReason) && (
        <div className="flex items-start gap-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
          <Badge variant="secondary" className="shrink-0">
            Rejected claims
          </Badge>
          <span>
            {rows
              .filter((row) => row.status === "rejected" && row.rejectionReason)
              .map((row) => `${row.requestCode}: ${row.rejectionReason}`)
              .join(" · ")}
          </span>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => !next && setDeleteTarget(null)}
        title="Delete reimbursement?"
        description={
          <>
            Claim{" "}
            <span className="font-medium text-foreground">
              {deleteTarget?.requestCode ?? "this claim"}
            </span>{" "}
            is removed from the reimbursement ledger. Paid claims should be reviewed through
            Accounts instead.
          </>
        }
        confirmLabel="Delete claim"
        destructive
        onConfirm={remove}
      />

      {previewDoc && (
        <DocumentPreviewDialog
          open={Boolean(previewDoc)}
          onOpenChange={(open) => {
            if (!open) setPreviewDoc(null);
          }}
          fileName={previewDoc.fileName}
          docType="Reimbursement Bill"
          previewUrl={`/api/documents/preview?key=${encodeURIComponent(previewDoc.key)}&name=${encodeURIComponent(previewDoc.fileName)}`}
          downloadUrl={`/api/documents/file?key=${encodeURIComponent(previewDoc.key)}&name=${encodeURIComponent(previewDoc.fileName)}&download=1`}
        />
      )}
    </div>
  );
}
