"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Plus, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { StatusBadge } from "@/components/shared/StatusBadge";
import {
  createTaskAction,
  deleteTaskAction,
  updateTaskStatusAction,
} from "@/actions/support.actions";
import { fmtDate } from "@/lib/format";

export interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  startDate: string | null;
  dueDate: string | null;
  priority: string;
  status: string;
  assignedTo: string | null;
  clientName: string;
  createdByName: string;
  createdAt: string;
}

export function TasksClient({
  currentUserId,
  tasks,
  dealOptions,
  clientOptions,
}: {
  currentUserId: string;
  tasks: TaskRow[];
  dealOptions: SearchableOption[];
  clientOptions: SearchableOption[];
}) {
  const router = useRouter();
  const [filterMode, setFilterMode] = useState<"open" | "assigned_to_me" | "completed" | "all">(
    "open",
  );
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<"low" | "medium" | "high">("medium");
  const [dealId, setDealId] = useState("");
  const [clientId, setClientId] = useState("");

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (filterMode === "open") return t.status !== "done" && t.status !== "completed";
      if (filterMode === "completed") return t.status === "done" || t.status === "completed";
      if (filterMode === "assigned_to_me") return t.assignedTo === currentUserId;
      return true;
    });
  }, [tasks, filterMode, currentUserId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    if (!startDate || !dueDate) {
      toast.error("Start date and due date are required.");
      return;
    }
    if (startDate > dueDate) {
      toast.error("Due date must be on or after the start date.");
      return;
    }
    setBusy(true);
    const res = await createTaskAction({
      title: title.trim(),
      description: description.trim() || undefined,
      startDate,
      dueDate,
      priority,
      dealId: dealId || undefined,
      clientId: clientId || undefined,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Task created.");
    setTitle("");
    setDescription("");
    setStartDate("");
    setDueDate("");
    setPriority("medium");
    setDealId("");
    setClientId("");
    setOpen(false);
    router.refresh();
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tasks &amp; Reminders</h1>
        <p className="text-sm text-muted-foreground">
          Every task you create is routed to Admin and Management for visibility.
        </p>
      </div>

      <Card>
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="w-52">
            <SearchableSelect
              options={[
                { value: "open", label: "Open tasks" },
                { value: "assigned_to_me", label: "Assigned to me" },
                { value: "completed", label: "Completed" },
                { value: "all", label: "All" },
              ]}
              value={filterMode}
              onValueChange={(v) =>
                setFilterMode(v as "open" | "assigned_to_me" | "completed" | "all")
              }
            />
          </div>
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" />
            New Task
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Task</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Timeline</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Priority</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Client</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Created by</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((t) => (
                <tr key={t.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <p className="font-medium text-foreground">{t.title}</p>
                    {t.description && (
                      <p className="text-xs text-muted-foreground line-clamp-1">{t.description}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {t.startDate || t.dueDate ? (
                      <span className="tabular-nums">
                        {t.startDate ? fmtDate(t.startDate) : "—"}
                        <span className="mx-1.5 text-muted-foreground/60">→</span>
                        {t.dueDate ? fmtDate(t.dueDate) : "—"}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={t.priority} />
                  </td>
                  <td className="px-4 py-3">{t.clientName}</td>
                  <td className="px-4 py-3 text-muted-foreground">{t.createdByName}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={t.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {t.status !== "done" && t.status !== "completed" && (
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Mark completed"
                          onClick={async () => {
                            const res = await updateTaskStatusAction({
                              id: t.id,
                              status: "done",
                            });
                            if (res.error) toast.error(res.error);
                            else {
                              toast.success("Task completed.");
                              router.refresh();
                            }
                          }}
                        >
                          <Check className="h-4 w-4 text-emerald-600" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Delete task"
                        onClick={async () => {
                          const res = await deleteTaskAction(t.id);
                          if (res.error) toast.error(res.error);
                          else {
                            toast.success("Task deleted.");
                            router.refresh();
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    No tasks found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle>New Task / Reminder</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="t-title">Title *</Label>
              <Input
                id="t-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="t-desc">Details</Label>
              <textarea
                id="t-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="t-start">Start Date *</Label>
                <Input
                  id="t-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="t-due">Due Date *</Label>
                <Input
                  id="t-due"
                  type="date"
                  value={dueDate}
                  min={startDate || undefined}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Priority</Label>
                <SearchableSelect
                  options={[
                    { value: "low", label: "Low" },
                    { value: "medium", label: "Medium" },
                    { value: "high", label: "High" },
                  ]}
                  value={priority}
                  onValueChange={(v) => setPriority(v as "low" | "medium" | "high")}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Related Deal</Label>
                <SearchableSelect
                  options={dealOptions}
                  value={dealId}
                  onValueChange={setDealId}
                  placeholder="Optional"
                  searchPlaceholder="Search deal #..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Related Client</Label>
                <SearchableSelect
                  options={clientOptions}
                  value={clientId}
                  onValueChange={setClientId}
                  placeholder="Optional"
                  searchPlaceholder="Search client..."
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating..." : "Create Task"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
