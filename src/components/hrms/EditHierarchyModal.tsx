"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { updateEmployeeHierarchyAndGradeAction } from "@/actions/employee-profile.actions";

export interface HierarchyEditEmployee {
  id: string;
  fullName: string;
  designation: string | null;
  staffGrade: string | null;
  lineManagerId: string | null;
  hierarchyOrder?: number | null;
}

export function EditHierarchyModal({
  employees,
  ceoId,
}: {
  employees: HierarchyEditEmployee[];
  ceoId?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const managerOptions: SearchableOption[] = [
    { value: "", label: "Reports to CEO / Top-Level" },
    ...employees.map((e) => ({
      value: e.id,
      label: e.fullName,
      sublabel: e.designation || undefined,
    })),
  ];

  const handleUpdate = (
    profileId: string,
    patch: { staffGrade?: string | null; lineManagerId?: string | null; hierarchyOrder?: number | null },
  ) => {
    startTransition(async () => {
      const res = await updateEmployeeHierarchyAndGradeAction({
        profileId,
        ...patch,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Updated.");
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          <Pencil className="h-3.5 w-3.5 mr-1.5" />
          Edit Hierarchy &amp; Grades
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[82vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Edit Organization Hierarchy &amp; Staff Grades</DialogTitle>
          <DialogDescription>
            Assign each employee&apos;s reporting manager and staff grade. Changes update the
            hierarchy chart immediately.
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto divide-y divide-border pr-1">
          {employees.map((emp) => {
            const isCeo =
              (ceoId && emp.id === ceoId) ||
              /\bc\.?e\.?o\b|chief executive/i.test(emp.designation ?? "");
            return (
            <div
              key={emp.id}
              className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-medium text-sm truncate">{emp.fullName}</div>
                <div className="text-xs text-muted-foreground truncate">
                  {emp.designation || "Employee"}
                </div>
              </div>
              {isCeo ? (
                <span className="inline-flex items-center rounded-full bg-slate-900 text-white px-3 py-1 text-xs font-medium shrink-0">
                  Chief Executive (Locked)
                </span>
              ) : (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Input
                  type="number"
                  min={0}
                  max={9999}
                  defaultValue={emp.hierarchyOrder ?? ""}
                  disabled={isPending}
                  placeholder="#"
                  title="Display order under manager (lower shows first)"
                  aria-label={`Hierarchy order for ${emp.fullName}`}
                  className="w-[68px] h-9 text-xs tabular-nums"
                  onBlur={(e) => {
                    const raw = e.target.value.trim();
                    const next = raw === "" ? null : Number(raw);
                    if (next !== null && (!Number.isInteger(next) || next < 0)) return;
                    if (next === (emp.hierarchyOrder ?? null)) return;
                    handleUpdate(emp.id, { hierarchyOrder: next });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                />
                <div className="w-[210px]">
                  <SearchableSelect
                    options={managerOptions.filter((o) => o.value !== emp.id)}
                    value={emp.lineManagerId ?? ""}
                    disabled={isPending}
                    placeholder="Reports to..."
                    searchPlaceholder="Search manager..."
                    onValueChange={(val) =>
                      handleUpdate(emp.id, { lineManagerId: val || null })
                    }
                  />
                </div>
                <Select
                  disabled={isPending}
                  value={emp.staffGrade || "unassigned"}
                  onValueChange={(v) =>
                    handleUpdate(emp.id, {
                      staffGrade: v === "unassigned" ? null : v,
                    })
                  }
                >
                  <SelectTrigger className="w-[170px] h-9 text-xs">
                    <SelectValue placeholder="Staff Grade" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                    <SelectItem value="management">Management</SelectItem>
                    <SelectItem value="middle_management">Middle Management</SelectItem>
                    <SelectItem value="lower_staff">Lower Staff</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              )}
            </div>
          );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
