"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { SearchInput } from "@/components/shared/TableControls";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { fmtDate } from "@/lib/format";
import {
  bucketForReminder,
  reminderStatusLabel,
  type ReminderBucket,
} from "@/lib/renewal-reminders";
import {
  completeRenewalReminderAction,
  createRenewalReminderAction,
  deleteRenewalReminderAction,
  reopenRenewalReminderAction,
  updateRenewalReminderAction,
} from "@/actions/renewal-reminders.actions";

export interface RenewalReminderListRow {
  id: string;
  clientId: string;
  clientName: string;
  clientDeleted: boolean;
  reminderDate: string;
  remarks: string | null;
  status: string;
  completedAt: string | null;
  creatorName: string;
  creatorEmail: string;
  createdBy: string;
  teamName: string | null;
  createdAt: string;
  canEdit: boolean;
  canDelete: boolean;
}

interface RenewalRemindersClientProps {
  today: string;
  rows: RenewalReminderListRow[];
  clientOptions: SearchableOption[];
  creatorOptions: SearchableOption[];
  showCreatorFilter: boolean;
}

type TabValue = "all" | "today" | "overdue" | "upcoming" | "done";

const TAB_ORDER: { value: TabValue; label: string }[] = [
  { value: "all", label: "All" },
  { value: "today", label: "Due Today" },
  { value: "overdue", label: "Overdue" },
  { value: "upcoming", label: "Upcoming" },
  { value: "done", label: "Done" },
];

function statusClasses(label: string): string {
  switch (label) {
    case "Overdue":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "Due Today":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "Done":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    default:
      return "bg-sky-50 text-sky-700 border-sky-200";
  }
}

export function RenewalRemindersClient({
  today,
  rows,
  clientOptions,
  creatorOptions,
  showCreatorFilter,
}: RenewalRemindersClientProps) {
  const router = useRouter();

  const [tab, setTab] = useState<TabValue>("all");
  const [search, setSearch] = useState("");
  const [creatorId, setCreatorId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RenewalReminderListRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RenewalReminderListRow | null>(null);

  const [form, setForm] = useState({ clientId: "", reminderDate: "", remarks: "" });

  const openCreate = () => {
    setEditing(null);
    setForm({ clientId: "", reminderDate: today, remarks: "" });
    setOpen(true);
  };

  const openEdit = (row: RenewalReminderListRow) => {
    setEditing(row);
    setForm({
      clientId: row.clientId,
      reminderDate: row.reminderDate,
      remarks: row.remarks ?? "",
    });
    setOpen(true);
  };

  const bucketCounts = useMemo(() => {
    const counts: Record<ReminderBucket, number> = {
      overdue: 0,
      today: 0,
      upcoming: 0,
      done: 0,
    };
    for (const row of rows) {
      counts[bucketForReminder(row.status, row.reminderDate, today)] += 1;
    }
    return counts;
  }, [rows, today]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (tab !== "all") {
        const bucket = bucketForReminder(row.status, row.reminderDate, today);
        if (tab === "today" && bucket !== "today") return false;
        if (tab === "overdue" && bucket !== "overdue") return false;
        if (tab === "upcoming" && bucket !== "upcoming") return false;
        if (tab === "done" && bucket !== "done") return false;
      }
      if (creatorId && row.createdBy !== creatorId) return false;
      if (from && row.reminderDate < from) return false;
      if (to && row.reminderDate > to) return false;
      if (!term) return true;
      return (
        row.clientName.toLowerCase().includes(term) ||
        (row.remarks ?? "").toLowerCase().includes(term) ||
        row.creatorName.toLowerCase().includes(term)
      );
    });
  }, [rows, tab, today, creatorId, from, to, search]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!form.clientId) {
      toast.error("Select a client.");
      return;
    }
    if (!form.reminderDate) {
      toast.error("Choose a reminder date.");
      return;
    }

    setBusy(true);
    const payload = {
      clientId: form.clientId,
      reminderDate: form.reminderDate,
      remarks: form.remarks.trim() ? form.remarks.trim() : null,
    };
    const res = editing
      ? await updateRenewalReminderAction({ id: editing.id, ...payload })
      : await createRenewalReminderAction(payload);
    setBusy(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success(editing ? "Reminder updated." : "Reminder created.");
    setOpen(false);
    setEditing(null);
    router.refresh();
  };

  const runRowAction = async (
    row: RenewalReminderListRow,
    action: () => Promise<{ error?: string }>,
    successMessage: string,
  ) => {
    if (busyRowId) return;
    setBusyRowId(row.id);
    const res = await action();
    setBusyRowId(null);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(successMessage);
    router.refresh();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await runRowAction(
      deleteTarget,
      () => deleteRenewalReminderAction(deleteTarget.id),
      "Reminder deleted.",
    );
    setDeleteTarget(null);
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Renewal Reminders</h1>
          <p className="text-sm text-muted-foreground">
            Schedule client renewal follow-ups. Due reminders appear in your dashboard bell.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <TableExportButton
            title="Renewal Reminders"
            filename="renewal-reminders"
            columns={[
              { key: "client", header: "Client" },
              { key: "date", header: "Reminder Date" },
              { key: "remarks", header: "Remarks" },
              { key: "creator", header: "Created By" },
              { key: "team", header: "Team" },
              { key: "status", header: "Status" },
            ]}
            rows={filtered.map((row) => ({
              client: row.clientName,
              date: row.reminderDate,
              remarks: row.remarks ?? "",
              creator: row.creatorName,
              team: row.teamName ?? "",
              status: reminderStatusLabel(row.status, row.reminderDate, today),
            }))}
            dateKey="date"
          />
          <Button size="sm" onClick={openCreate}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Add Reminder
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabValue)}>
        <TabsList>
          {TAB_ORDER.map((item) => (
            <TabsTrigger key={item.value} value={item.value}>
              {item.label} (
              {item.value === "all" ? rows.length : bucketCounts[item.value as ReminderBucket]})
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="grid gap-2 md:grid-cols-4">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search client or remarks..."
            />
            {showCreatorFilter ? (
              <SearchableSelect
                options={creatorOptions}
                value={creatorId}
                onValueChange={setCreatorId}
                placeholder="All creators"
              />
            ) : null}
            <div>
              <Label htmlFor="reminder-from" className="sr-only">
                From date
              </Label>
              <Input
                id="reminder-from"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                aria-label="From date"
              />
            </div>
            <div>
              <Label htmlFor="reminder-to" className="sr-only">
                To date
              </Label>
              <Input
                id="reminder-to"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                aria-label="To date"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3">Client</th>
                  <th className="text-left px-4 py-3">Reminder Date</th>
                  <th className="text-left px-4 py-3">Remarks</th>
                  <th className="text-left px-4 py-3">Created By</th>
                  <th className="text-left px-4 py-3">Team</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-right px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((row) => {
                  const statusLabel = reminderStatusLabel(row.status, row.reminderDate, today);
                  const rowBusy = busyRowId === row.id;
                  return (
                    <tr key={row.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium">
                        {row.clientName}
                        {row.clientDeleted ? (
                          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                            (deleted)
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                        {fmtDate(row.reminderDate)}
                      </td>
                      <td className="px-4 py-3 max-w-[280px] truncate" title={row.remarks ?? ""}>
                        {row.remarks || "—"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{row.creatorName}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                        {row.teamName || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${statusClasses(statusLabel)}`}
                        >
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {row.canEdit ? (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={rowBusy}
                                onClick={() => openEdit(row)}
                                title="Edit reminder"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              {row.status === "done" ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={rowBusy}
                                  onClick={() =>
                                    void runRowAction(
                                      row,
                                      () => reopenRenewalReminderAction(row.id),
                                      "Reminder reopened.",
                                    )
                                  }
                                  title="Reopen reminder"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </Button>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={rowBusy}
                                  onClick={() =>
                                    void runRowAction(
                                      row,
                                      () => completeRenewalReminderAction(row.id),
                                      "Reminder marked done.",
                                    )
                                  }
                                  title="Mark done"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </>
                          ) : null}
                          {row.canDelete ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={rowBusy}
                              onClick={() => setDeleteTarget(row)}
                              title="Delete reminder"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                      No reminders in this view.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Reminder" : "Add Reminder"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Client</Label>
              <SearchableSelect
                options={clientOptions}
                value={form.clientId}
                onValueChange={(value) => setForm((prev) => ({ ...prev, clientId: value }))}
                placeholder="Select client"
                searchPlaceholder="Search clients..."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reminder-date">Reminder Date</Label>
              <Input
                id="reminder-date"
                type="date"
                value={form.reminderDate}
                min={editing ? undefined : today}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, reminderDate: event.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reminder-remarks">Remarks (optional)</Label>
              <Textarea
                id="reminder-remarks"
                value={form.remarks}
                maxLength={1000}
                rows={4}
                placeholder="What should be discussed on this call?"
                onChange={(event) => setForm((prev) => ({ ...prev, remarks: event.target.value }))}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : editing ? "Save Changes" : "Create Reminder"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => !next && setDeleteTarget(null)}
        title="Delete reminder?"
        description={
          <>
            The reminder for{" "}
            <span className="font-medium text-foreground">
              {deleteTarget?.clientName ?? "this client"}
            </span>{" "}
            stops appearing in the dashboard bell. Completed history is kept.
          </>
        }
        confirmLabel="Delete reminder"
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}
