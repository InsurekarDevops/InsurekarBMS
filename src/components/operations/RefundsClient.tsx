"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import {
  FileText,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  BadgeCheck,
  Eye,
  Receipt,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/EmptyState";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { DocumentPreviewDialog } from "@/components/shared/DocumentPreviewDialog";
import { Field } from "@/components/shared/Field";
import { fmtDate, fmtPKR } from "@/lib/format";
import { parseRefundSheet, type ParsedRow } from "@/lib/refunds";
import { uploadDocumentToR2 } from "@/lib/r2-client";
import {
  createRefundAction,
  deleteRefundAction,
  deleteRefundDocumentAction,
  importRefundsAction,
  listRefundDocumentsAction,
  saveRefundRemarksAction,
  updateRefundDetailsAction,
  updateRefundStatusAction,
} from "@/actions/refunds.actions";

import { todayInKarachi } from "@/lib/notifications";
export interface RefundDocument {
  id: string;
  documentType: string;
  fileName: string;
  storagePath: string;
}

export interface RefundRow {
  id: string;
  srNo: number | null;
  name: string;
  policyNo: string;
  agentName: string | null;
  doName: string | null;
  premium: string;
  refunded: string;
  refundProcessDate: string | null;
  status: string;
  remarks: string;
  documents: RefundDocument[];
}

export interface RefundPermissions {
  add: boolean;
  edit: boolean;
  status: boolean;
  import: boolean;
  remarks: boolean;
  export: boolean;
  remove: boolean;
}

interface FormState {
  name: string;
  policyNo: string;
  agentName: string;
  premium: string;
  doName: string;
  refunded: string;
  refundProcessDate: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  policyNo: "",
  agentName: "",
  premium: "",
  doName: "",
  refunded: "0",
  refundProcessDate: "",
};

const DOC_TYPES = [
  { value: "refusal_letter", label: "Refusal Letter" },
  { value: "policy", label: "Policy Document" },
];

export function RefundsClient({
  initialRefunds,
  permissions,
}: {
  initialRefunds: RefundRow[];
  permissions: RefundPermissions;
}) {
  const router = useRouter();
  const [previewDoc, setPreviewDoc] = useState<{ fileName: string; storagePath: string } | null>(
    null,
  );
  const [rows, setRows] = useState(initialRefunds);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isPending, startTransition] = useTransition();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RefundRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);

  const [statusRow, setStatusRow] = useState<RefundRow | null>(null);
  const [statusForm, setStatusForm] = useState({ status: "paid", refunded: "0", date: "" });

  const [remarkRow, setRemarkRow] = useState<RefundRow | null>(null);
  const [remarkText, setRemarkText] = useState("");

  const [docsRow, setDocsRow] = useState<RefundRow | null>(null);
  const [docs, setDocs] = useState<RefundDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docType, setDocType] = useState("refusal_letter");
  const [uploading, setUploading] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ParsedRow[] | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [deleteRow, setDeleteRow] = useState<RefundRow | null>(null);

  useEffect(() => {
    setRows(initialRefunds);
  }, [initialRefunds]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesTerm =
        !term ||
        row.name.toLowerCase().includes(term) ||
        row.policyNo.toLowerCase().includes(term) ||
        (row.doName ?? "").toLowerCase().includes(term) ||
        (row.agentName ?? "").toLowerCase().includes(term);
      const matchesStatus = statusFilter === "all" || row.status === statusFilter;
      return matchesTerm && matchesStatus;
    });
  }, [rows, search, statusFilter]);

  const totals = useMemo(() => {
    const paid = rows.filter((row) => row.status === "paid");
    const refunded = rows.reduce((sum, row) => sum + Number(row.refunded || 0), 0);
    const premium = rows.reduce((sum, row) => sum + Number(row.premium || 0), 0);
    return {
      count: rows.length,
      paid: paid.length,
      pending: rows.length - paid.length,
      refunded,
      premium,
    };
  }, [rows]);

  const refresh = () => router.refresh();

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (row: RefundRow) => {
    setEditing(row);
    setForm({
      name: row.name,
      policyNo: row.policyNo,
      agentName: row.agentName ?? "",
      premium: row.premium,
      doName: row.doName ?? "",
      refunded: row.refunded,
      refundProcessDate: row.refundProcessDate ?? "",
    });
    setFormOpen(true);
  };

  const submitForm = () => {
    startTransition(async () => {
      const values = {
        name: form.name,
        policyNo: form.policyNo,
        agentName: form.agentName || null,
        premium: form.premium,
        doName: form.doName || null,
        refunded: form.refunded || "0",
        refundProcessDate: form.refundProcessDate || null,
      };

      const result = editing
        ? await updateRefundDetailsAction({ id: editing.id, values })
        : await createRefundAction(values);

      if (result.error) {
        toast.error(result.error);
        return;
      }

      toast.success(editing ? "Refund updated." : "Refund added.");
      setFormOpen(false);
      refresh();
    });
  };

  const openStatus = (row: RefundRow) => {
    setStatusRow(row);
    setStatusForm({
      status: row.status === "paid" ? "not_paid" : "paid",
      refunded: row.refunded,
      date: row.refundProcessDate ?? todayInKarachi(),
    });
  };

  const submitStatus = () => {
    if (!statusRow) return;
    startTransition(async () => {
      const result = await updateRefundStatusAction({
        id: statusRow.id,
        status: statusForm.status as "paid" | "not_paid",
        refunded: statusForm.refunded,
        refundProcessDate: statusForm.date || null,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Refund status updated.");
      setStatusRow(null);
      refresh();
    });
  };

  const openRemarks = (row: RefundRow) => {
    setRemarkRow(row);
    setRemarkText(row.remarks);
  };

  const submitRemarks = () => {
    if (!remarkRow) return;
    startTransition(async () => {
      const result = await saveRefundRemarksAction({ id: remarkRow.id, remarks: remarkText });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setRows((current) =>
        current.map((row) => (row.id === remarkRow.id ? { ...row, remarks: remarkText } : row)),
      );
      toast.success("Remarks saved.");
      setRemarkRow(null);
    });
  };

  const openDocs = async (row: RefundRow) => {
    setDocsRow(row);
    setDocs(row.documents);
    setDocsLoading(true);
    const result = await listRefundDocumentsAction({ id: row.id });
    setDocsLoading(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    if (result.data) setDocs(result.data);
  };

  const uploadDoc = async (file: File | null) => {
    if (!file || !docsRow) return;
    setUploading(true);
    const uploaded = await uploadDocumentToR2({
      file,
      folder: "refunds",
      entityId: docsRow.id,
      docType,
    });
    setUploading(false);
    if (uploaded.error) {
      toast.error(uploaded.error);
      return;
    }
    toast.success("Document uploaded.");
    const result = await listRefundDocumentsAction({ id: docsRow.id });
    if (result.data) setDocs(result.data);
    refresh();
  };

  const removeDoc = (doc: RefundDocument) => {
    startTransition(async () => {
      const result = await deleteRefundDocumentAction({ id: doc.id });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setDocs((current) => current.filter((item) => item.id !== doc.id));
      toast.success("Document removed.");
      refresh();
    });
  };

  const submitDelete = () => {
    if (!deleteRow) return;
    startTransition(async () => {
      const result = await deleteRefundAction({ id: deleteRow.id });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Refund deleted.");
      setDeleteRow(null);
      refresh();
    });
  };

  const handleImportFile = async (file: File | null) => {
    setImportError(null);
    setImportRows(null);
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false });
      const parsed = parseRefundSheet(
        aoa,
        rows.map((row) => row.policyNo),
      );
      if (parsed.length === 0) {
        setImportError("No usable rows found in this sheet.");
        return;
      }
      setImportRows(parsed);
    } catch {
      setImportError("Could not read this file. Please upload a valid .xlsx or .xls sheet.");
    }
  };

  const submitImport = () => {
    const valid = (importRows ?? []).filter((row) => row.errors.length === 0);
    if (valid.length === 0) {
      toast.error("No valid rows to import.");
      return;
    }
    startTransition(async () => {
      const result = await importRefundsAction({
        rows: valid.map((row) => ({
          name: row.name,
          policyNo: row.policy_no,
          agentName: row.agent_name || null,
          premium: row.premium.toFixed(2),
          doName: row.do_name || null,
          refunded: (row.refunded ?? 0).toFixed(2),
          refundProcessDate: null,
        })),
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `Imported ${result.data?.inserted ?? 0} row(s), skipped ${result.data?.skipped ?? 0}.`,
      );
      setImportOpen(false);
      setImportRows(null);
      refresh();
    });
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Refunds &amp; Cancellations</h1>
          <p className="text-sm text-muted-foreground">
            {filtered.length} of {rows.length} refund records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {permissions.export && (
            <TableExportButton
              title="Refunds"
              filename="refunds"
              dateKey="processDate"
              columns={[
                { key: "policyNo", header: "Policy #" },
                { key: "name", header: "Name" },
                { key: "agentName", header: "Agent" },
                { key: "doName", header: "DO" },
                { key: "premium", header: "Premium" },
                { key: "refunded", header: "Refunded" },
                { key: "status", header: "Status" },
                { key: "processDate", header: "Process Date" },
              ]}
              rows={filtered.map((row) => ({
                policyNo: row.policyNo,
                name: row.name,
                agentName: row.agentName ?? "",
                doName: row.doName ?? "",
                premium: Number(row.premium || 0),
                refunded: Number(row.refunded || 0),
                status: row.status === "paid" ? "Paid" : "Not Paid",
                processDate: row.refundProcessDate ?? "",
              }))}
            />
          )}
          {permissions.import && (
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => {
                setImportRows(null);
                setImportError(null);
                setImportOpen(true);
              }}
            >
              <Upload className="h-4 w-4" /> Import
            </Button>
          )}
          {permissions.add && (
            <Button className="gap-2" onClick={openAdd}>
              <Plus className="h-4 w-4" /> Add Refund
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard label="Total Records" value={totals.count.toString()} icon={Receipt} />
        <SummaryCard label="Refunded" value={fmtPKR(totals.refunded)} icon={BadgeCheck} />
        <SummaryCard label="Not Paid" value={totals.pending.toString()} icon={FileText} />
        <SummaryCard label="Paid" value={totals.paid.toString()} icon={BadgeCheck} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search policy #, name, agent or DO..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="not_paid">Not Paid</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12 font-semibold">#</TableHead>
                <TableHead className="font-semibold">Policy #</TableHead>
                <TableHead className="font-semibold">Name</TableHead>
                <TableHead className="font-semibold">DO</TableHead>
                <TableHead className="text-right font-semibold">Premium</TableHead>
                <TableHead className="text-right font-semibold">Refunded</TableHead>
                <TableHead className="font-semibold">Processed</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="text-right font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="text-muted-foreground">{row.srNo ?? "—"}</TableCell>
                  <TableCell className="font-medium">{row.policyNo}</TableCell>
                  <TableCell>
                    <div>{row.name}</div>
                    {row.agentName && (
                      <div className="text-xs text-muted-foreground">Agent: {row.agentName}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{row.doName ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {fmtPKR(Number(row.premium))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {fmtPKR(Number(row.refunded))}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {row.refundProcessDate ? fmtDate(row.refundProcessDate) : "—"}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="secondary"
                      className={
                        row.status === "paid"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
                      }
                    >
                      {row.status === "paid" ? "Paid" : "Not Paid"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {permissions.status && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title="Update status"
                          onClick={() => openStatus(row)}
                        >
                          <BadgeCheck className="h-4 w-4" />
                        </Button>
                      )}
                      {permissions.edit && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title="Edit refund"
                          onClick={() => openEdit(row)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {permissions.remarks && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title="Remarks"
                          onClick={() => openRemarks(row)}
                        >
                          <MessageSquare
                            className={row.remarks ? "h-4 w-4 text-primary" : "h-4 w-4"}
                          />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        title="Documents"
                        onClick={() => void openDocs(row)}
                      >
                        <FileText
                          className={row.documents.length > 0 ? "h-4 w-4 text-primary" : "h-4 w-4"}
                        />
                      </Button>
                      {permissions.remove && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          title="Delete refund"
                          onClick={() => setDeleteRow(row)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={9} className="py-4">
                    <EmptyState
                      icon={Receipt}
                      title="No refund records"
                      description={
                        rows.length === 0
                          ? "Add a refund or import a sheet to get started."
                          : "No refunds match the current search and status filters."
                      }
                    />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Add / edit */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Refund" : "Add Refund"}</DialogTitle>
            <DialogDescription>
              Policy-level refund tracking. Status changes are handled separately.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Name" required>
              <Input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </Field>
            <Field label="Policy #" required>
              <Input
                value={form.policyNo}
                onChange={(event) => setForm({ ...form, policyNo: event.target.value })}
              />
            </Field>
            <Field label="Agent Name">
              <Input
                value={form.agentName}
                onChange={(event) => setForm({ ...form, agentName: event.target.value })}
              />
            </Field>
            <Field label="DO Name">
              <Input
                value={form.doName}
                onChange={(event) => setForm({ ...form, doName: event.target.value })}
              />
            </Field>
            <Field label="Premium" required>
              <Input
                inputMode="decimal"
                value={form.premium}
                onChange={(event) => setForm({ ...form, premium: event.target.value })}
              />
            </Field>
            <Field label="Refunded">
              <Input
                inputMode="decimal"
                value={form.refunded}
                onChange={(event) => setForm({ ...form, refunded: event.target.value })}
              />
            </Field>
            <Field label="Process Date">
              <Input
                type="date"
                value={form.refundProcessDate}
                onChange={(event) => setForm({ ...form, refundProcessDate: event.target.value })}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submitForm} disabled={isPending}>
              {isPending ? "Saving..." : editing ? "Save Changes" : "Add Refund"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Status */}
      <Dialog open={!!statusRow} onOpenChange={(open) => !open && setStatusRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Refund Status</DialogTitle>
            <DialogDescription>
              {statusRow ? `${statusRow.policyNo} — ${statusRow.name}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Status" required>
              <Select
                value={statusForm.status}
                onValueChange={(value) => setStatusForm({ ...statusForm, status: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="paid">Paid</SelectItem>
                  <SelectItem value="not_paid">Not Paid</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Refunded Amount">
              <Input
                inputMode="decimal"
                value={statusForm.refunded}
                onChange={(event) => setStatusForm({ ...statusForm, refunded: event.target.value })}
              />
            </Field>
            <Field label="Process Date">
              <Input
                type="date"
                value={statusForm.date}
                onChange={(event) => setStatusForm({ ...statusForm, date: event.target.value })}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusRow(null)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submitStatus} disabled={isPending}>
              {isPending ? "Saving..." : "Save Status"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remarks */}
      <Dialog open={!!remarkRow} onOpenChange={(open) => !open && setRemarkRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Refund Remarks</DialogTitle>
            <DialogDescription>
              {remarkRow ? `${remarkRow.policyNo} — ${remarkRow.name}` : ""}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={5}
            value={remarkText}
            onChange={(event) => setRemarkText(event.target.value)}
            placeholder="Internal notes about this refund..."
            className="resize-none"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemarkRow(null)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submitRemarks} disabled={isPending}>
              {isPending ? "Saving..." : "Save Remarks"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Documents */}
      <Dialog open={!!docsRow} onOpenChange={(open) => !open && setDocsRow(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Refund Documents</DialogTitle>
            <DialogDescription>
              {docsRow ? `${docsRow.policyNo} — ${docsRow.name}` : ""}
            </DialogDescription>
          </DialogHeader>

          {permissions.edit && (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
              <div className="w-40">
                <Label className="text-xs">Type</Label>
                <Select value={docType} onValueChange={setDocType}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DOC_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label
                htmlFor="refund-doc-upload"
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm hover:bg-muted"
              >
                <Upload className="h-4 w-4" />
                {uploading ? "Uploading..." : "Choose file"}
              </label>
              <input
                id="refund-doc-upload"
                type="file"
                className="hidden"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                disabled={uploading}
                onChange={(event) => {
                  void uploadDoc(event.target.files?.[0] ?? null);
                  event.target.value = "";
                }}
              />
            </div>
          )}

          <div className="space-y-2">
            {docsLoading ? (
              <p className="py-4 text-center text-sm text-muted-foreground">Loading documents...</p>
            ) : docs.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No documents uploaded for this refund.
              </p>
            ) : (
              docs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 rounded-md border px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{doc.fileName}</div>
                    <div className="text-xs text-muted-foreground">
                      {DOC_TYPES.find((type) => type.value === doc.documentType)?.label ??
                        doc.documentType}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title="Open"
                      onClick={() =>
                        setPreviewDoc({
                          fileName: doc.fileName,
                          storagePath: doc.storagePath,
                        })
                      }
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    {permissions.edit && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive"
                        title="Remove"
                        onClick={() => removeDoc(doc)}
                        disabled={isPending}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Import */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Import Refund Sheet</DialogTitle>
            <DialogDescription>
              Columns: Name, Policy No, Agent, Premium, DO, Process Date. Duplicate policy numbers
              are skipped.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <label
              htmlFor="refund-import"
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm hover:bg-muted"
            >
              <Upload className="h-4 w-4" /> Choose .xlsx / .xls
            </label>
            <input
              id="refund-import"
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(event) => {
                void handleImportFile(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />

            {importError && <p className="text-sm text-destructive">{importError}</p>}

            {importRows && (
              <div className="max-h-64 overflow-y-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="font-semibold">Policy #</TableHead>
                      <TableHead className="font-semibold">Name</TableHead>
                      <TableHead className="font-semibold">DO</TableHead>
                      <TableHead className="text-right font-semibold">Premium</TableHead>
                      <TableHead className="font-semibold">Row Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {importRows.map((row, index) => (
                      <TableRow key={`${row.policy_no}-${index}`}>
                        <TableCell className="font-medium">{row.policy_no || "—"}</TableCell>
                        <TableCell>{row.name || "—"}</TableCell>
                        <TableCell>{row.do_name || "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.premium ? fmtPKR(row.premium) : "—"}
                        </TableCell>
                        <TableCell>
                          {row.errors.length === 0 ? (
                            <Badge
                              variant="secondary"
                              className="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"
                            >
                              Ready
                            </Badge>
                          ) : (
                            <span className="text-xs text-destructive">
                              {row.errors.join("; ")}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {importRows && (
              <p className="text-xs text-muted-foreground">
                {importRows.filter((row) => row.errors.length === 0).length} ready,{" "}
                {importRows.filter((row) => row.errors.length > 0).length} with errors (errors are
                skipped).
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setImportOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submitImport} disabled={isPending || !importRows}>
              {isPending ? "Importing..." : "Import Rows"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete */}
      <Dialog open={!!deleteRow} onOpenChange={(open) => !open && setDeleteRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete refund?</DialogTitle>
            <DialogDescription>
              {deleteRow
                ? `${deleteRow.policyNo} — ${deleteRow.name} will be removed along with its remarks and documents.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteRow(null)} disabled={isPending}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={submitDelete} disabled={isPending}>
              {isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {previewDoc && (
        <DocumentPreviewDialog
          open={Boolean(previewDoc)}
          onOpenChange={(open) => {
            if (!open) setPreviewDoc(null);
          }}
          fileName={previewDoc.fileName}
          docType="Refund Document"
          previewUrl={`/api/documents/preview?key=${encodeURIComponent(previewDoc.storagePath)}&name=${encodeURIComponent(previewDoc.fileName)}`}
          downloadUrl={`/api/documents/file?key=${encodeURIComponent(previewDoc.storagePath)}&name=${encodeURIComponent(previewDoc.fileName)}&download=1`}
        />
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-muted">
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="truncate text-lg font-semibold tabular-nums">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}
