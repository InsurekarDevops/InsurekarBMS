"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PackageCheck, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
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
import { EmptyState } from "@/components/shared/EmptyState";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { fmtDate, fmtPKR } from "@/lib/format";
import {
  createDispatchRecordAction,
  deleteDispatchRecordAction,
  updateDispatchRecordAction,
} from "@/actions/dispatch.actions";

export interface DispatchRow {
  id: string;
  recordKind: string;
  clientId: string | null;
  clientName: string | null;
  documentType: string;
  trackingNumber: string | null;
  dispatchDate: string;
  documentStatus: string;
  description: string | null;
  dispatcherName: string | null;
  receiverName: string | null;
  cardCount: number | null;
  chequeNumber: string | null;
  chequePayee: string | null;
  chequeAmount: string | null;
  chequeStatus: string | null;
}

export interface DispatchPermissions {
  add: boolean;
  edit: boolean;
  remove: boolean;
}

interface FormState {
  recordKind: "dispatched" | "received";
  documentStatus: "dispatched" | "received";
  clientId: string;
  clientName: string;
  dispatchDate: string;
  trackingNumber: string;
  documentType: string;
  description: string;
  dispatcherName: string;
  receiverName: string;
  cardCount: string;
  chequeNumber: string;
  chequePayee: string;
  chequeAmount: string;
  chequeStatus: string;
}

const DOCUMENT_TYPES = [
  "Policy Document",
  "Cover Note",
  "Cheque",
  "Fluctuation Cards",
  "Refusal Letter",
  "Other",
];

const emptyForm = (): FormState => ({
  recordKind: "dispatched",
  documentStatus: "dispatched",
  clientId: "",
  clientName: "",
  dispatchDate: new Date().toISOString().slice(0, 10),
  trackingNumber: "",
  documentType: "",
  description: "",
  dispatcherName: "",
  receiverName: "",
  cardCount: "",
  chequeNumber: "",
  chequePayee: "",
  chequeAmount: "",
  chequeStatus: "",
});

export function DispatchClient({
  initialRecords,
  clientOptions,
  permissions,
}: {
  initialRecords: DispatchRow[];
  clientOptions: SearchableOption[];
  permissions: DispatchPermissions;
}) {
  const router = useRouter();
  const [rows] = useState(initialRecords);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"dispatched" | "received">("dispatched");
  const [isPending, startTransition] = useTransition();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DispatchRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [deleteRow, setDeleteRow] = useState<DispatchRow | null>(null);

  useEffect(() => {
    setForm(emptyForm());
  }, []);

  const isCheque = form.documentType.toLowerCase().includes("cheque");
  const isCards = form.documentType === "Fluctuation Cards";

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      const inTab = row.recordKind === tab;
      const matches =
        !term ||
        (row.clientName ?? "").toLowerCase().includes(term) ||
        (row.documentType ?? "").toLowerCase().includes(term) ||
        (row.trackingNumber ?? "").toLowerCase().includes(term) ||
        (row.chequeNumber ?? "").toLowerCase().includes(term);
      return inTab && matches;
    });
  }, [rows, search, tab]);

  const openNew = () => {
    setEditing(null);
    setForm({ ...emptyForm(), recordKind: tab, documentStatus: tab });
    setFormOpen(true);
  };

  const openEdit = (row: DispatchRow) => {
    setEditing(row);
    setForm({
      recordKind: row.recordKind === "received" ? "received" : "dispatched",
      documentStatus: row.documentStatus === "received" ? "received" : "dispatched",
      clientId: row.clientId ?? "",
      clientName: row.clientName ?? "",
      dispatchDate: row.dispatchDate,
      trackingNumber: row.trackingNumber ?? "",
      documentType: row.documentType,
      description: row.description ?? "",
      dispatcherName: row.dispatcherName ?? "",
      receiverName: row.receiverName ?? "",
      cardCount: row.cardCount === null ? "" : String(row.cardCount),
      chequeNumber: row.chequeNumber ?? "",
      chequePayee: row.chequePayee ?? "",
      chequeAmount: row.chequeAmount ?? "",
      chequeStatus: row.chequeStatus ?? "",
    });
    setFormOpen(true);
  };

  const submit = () => {
    startTransition(async () => {
      const payload = {
        recordKind: form.recordKind,
        documentStatus: form.documentStatus,
        clientId: form.clientId || null,
        clientName: form.clientName || null,
        dispatchDate: form.dispatchDate,
        trackingNumber: form.trackingNumber || null,
        documentType: form.documentType,
        description: form.description || null,
        dispatcherName: form.dispatcherName || null,
        receiverName: form.receiverName || null,
        cardCount: isCards && form.cardCount !== "" ? Number(form.cardCount) : null,
        chequeNumber: isCheque ? form.chequeNumber || null : null,
        chequePayee: isCheque ? form.chequePayee || null : null,
        chequeAmount: isCheque ? form.chequeAmount || null : null,
        chequeStatus: isCheque ? form.chequeStatus || null : null,
      };

      const result = editing
        ? await updateDispatchRecordAction({ id: editing.id, ...payload })
        : await createDispatchRecordAction(payload);

      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(editing ? "Dispatch record updated." : "Dispatch record saved.");
      setFormOpen(false);
      router.refresh();
    });
  };

  const submitDelete = () => {
    if (!deleteRow) return;
    startTransition(async () => {
      const result = await deleteDispatchRecordAction({ id: deleteRow.id });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Dispatch record deleted.");
      setDeleteRow(null);
      router.refresh();
    });
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Policy Dispatch Records</h1>
          <p className="text-sm text-muted-foreground">
            {filtered.length} of {rows.length} records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={tab === "dispatched" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("dispatched")}
          >
            Dispatched
          </Button>
          <Button
            variant={tab === "received" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("received")}
          >
            Received
          </Button>
          {permissions.add && (
            <Button className="gap-2" onClick={openNew}>
              <Plus className="h-4 w-4" /> New Record
            </Button>
          )}
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search client, document type or tracking #..."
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
                <TableHead className="font-semibold">Date</TableHead>
                <TableHead className="font-semibold">Client</TableHead>
                <TableHead className="font-semibold">Document</TableHead>
                <TableHead className="font-semibold">Tracking #</TableHead>
                <TableHead className="font-semibold">Dispatcher</TableHead>
                <TableHead className="font-semibold">Receiver</TableHead>
                <TableHead className="font-semibold">Cheque</TableHead>
                <TableHead className="text-right font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="tabular-nums">{fmtDate(row.dispatchDate)}</TableCell>
                  <TableCell className="font-medium">{row.clientName ?? "—"}</TableCell>
                  <TableCell>
                    <div>{row.documentType}</div>
                    {row.description && (
                      <div className="max-w-[220px] truncate text-xs text-muted-foreground">
                        {row.description}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums">{row.trackingNumber ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{row.dispatcherName ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{row.receiverName ?? "—"}</TableCell>
                  <TableCell>
                    {row.chequeNumber ? (
                      <div className="space-y-0.5">
                        <div className="font-medium">{row.chequeNumber}</div>
                        <div className="text-xs text-muted-foreground">
                          {row.chequeAmount ? fmtPKR(Number(row.chequeAmount)) : "—"}
                          {row.chequeStatus ? ` · ${row.chequeStatus}` : ""}
                        </div>
                      </div>
                    ) : row.cardCount !== null ? (
                      <Badge variant="secondary">{row.cardCount} cards</Badge>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {permissions.edit && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title="Edit record"
                          onClick={() => openEdit(row)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {permissions.remove && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          title="Delete record"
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
                  <TableCell colSpan={8} className="py-4">
                    <EmptyState
                      icon={PackageCheck}
                      title="No dispatch records"
                      description={
                        rows.length === 0
                          ? "Add the first dispatch record to start tracking documents."
                          : "No records match the current search or tab."
                      }
                    />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Dispatch Record" : "New Dispatch Record"}</DialogTitle>
            <DialogDescription>
              Track documents and cheque movement between the office and clients.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Kind" required>
              <Select
                value={form.recordKind}
                onValueChange={(value) =>
                  setForm({
                    ...form,
                    recordKind: value === "received" ? "received" : "dispatched",
                    documentStatus: value === "received" ? "received" : "dispatched",
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="dispatched">Dispatched</SelectItem>
                  <SelectItem value="received">Received</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Date" required>
              <Input
                type="date"
                value={form.dispatchDate}
                onChange={(event) => setForm({ ...form, dispatchDate: event.target.value })}
              />
            </Field>
            <Field label="Document Type" required>
              <SearchableSelect
                options={DOCUMENT_TYPES.map((type) => ({ value: type, label: type }))}
                value={form.documentType}
                onValueChange={(value) => setForm({ ...form, documentType: value })}
                placeholder="Select document type"
                searchPlaceholder="Search type..."
              />
            </Field>
            <Field label="Client">
              <SearchableSelect
                options={clientOptions}
                value={form.clientId}
                onValueChange={(value) => setForm({ ...form, clientId: value })}
                placeholder="Select client"
                searchPlaceholder="Search clients..."
              />
            </Field>
            <Field label="Client Name (if not linked)">
              <Input
                value={form.clientName}
                onChange={(event) => setForm({ ...form, clientName: event.target.value })}
              />
            </Field>
            <Field label="Tracking #">
              <Input
                value={form.trackingNumber}
                onChange={(event) => setForm({ ...form, trackingNumber: event.target.value })}
              />
            </Field>
            <Field label="Dispatcher">
              <Input
                value={form.dispatcherName}
                onChange={(event) => setForm({ ...form, dispatcherName: event.target.value })}
              />
            </Field>
            <Field label="Receiver">
              <Input
                value={form.receiverName}
                onChange={(event) => setForm({ ...form, receiverName: event.target.value })}
              />
            </Field>
            {isCards && (
              <Field label="Card Count">
                <Input
                  inputMode="numeric"
                  value={form.cardCount}
                  onChange={(event) => setForm({ ...form, cardCount: event.target.value })}
                />
              </Field>
            )}
            {isCheque && (
              <>
                <Field label="Cheque #">
                  <Input
                    value={form.chequeNumber}
                    onChange={(event) => setForm({ ...form, chequeNumber: event.target.value })}
                  />
                </Field>
                <Field label="Cheque Payee">
                  <Input
                    value={form.chequePayee}
                    onChange={(event) => setForm({ ...form, chequePayee: event.target.value })}
                  />
                </Field>
                <Field label="Cheque Amount">
                  <Input
                    inputMode="decimal"
                    value={form.chequeAmount}
                    onChange={(event) => setForm({ ...form, chequeAmount: event.target.value })}
                  />
                </Field>
                <Field label="Cheque Status">
                  <Input
                    value={form.chequeStatus}
                    onChange={(event) => setForm({ ...form, chequeStatus: event.target.value })}
                  />
                </Field>
              </>
            )}
            <div className="sm:col-span-2 lg:col-span-3">
              <Field label="Description">
                <Textarea
                  rows={2}
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  className="resize-none"
                />
              </Field>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={isPending}>
              {isPending ? "Saving..." : editing ? "Save Changes" : "Save Record"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteRow} onOpenChange={(open) => !open && setDeleteRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete dispatch record?</DialogTitle>
            <DialogDescription>
              {deleteRow
                ? `${deleteRow.documentType} — ${deleteRow.clientName ?? "Unlinked client"} will be removed.`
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
    </div>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
    </div>
  );
}
