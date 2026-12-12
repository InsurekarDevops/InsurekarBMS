"use client";

import { useState, useTransition } from "react";
import { Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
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
import { UNDERWRITING_CLASSES } from "@/lib/underwriting";
import {
  createUnderwritingTemplateAction,
  deleteUnderwritingTemplateAction,
  getUnderwritingTemplates,
} from "@/actions/underwriting.actions";

interface TemplateRow {
  id: string;
  insurance_class: string;
  variant: string | null;
  label: string;
  mandatory: boolean;
  sort_order: number;
  active: boolean;
}

export function UnderwritingChecklistSettings() {
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [insuranceClass, setInsuranceClass] = useState<string>("marine");
  const [variant, setVariant] = useState<string>("quotation");
  const [label, setLabel] = useState("");
  const [mandatory, setMandatory] = useState(true);
  const [isPending, startTransition] = useTransition();

  const load = () => {
    startTransition(async () => {
      const result = await getUnderwritingTemplates();
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setTemplates(result.data ?? []);
    });
  };

  const rows = templates.filter(
    (template) =>
      template.insurance_class === insuranceClass &&
      (insuranceClass !== "guarantee" || template.variant === variant),
  );

  const add = () => {
    if (label.trim().length < 2) {
      toast.error("Requirement label is required.");
      return;
    }
    if (rows.some((row) => row.label.toLowerCase() === label.trim().toLowerCase())) {
      toast.error("That requirement already exists for this class.");
      return;
    }
    startTransition(async () => {
      const result = await createUnderwritingTemplateAction({
        insuranceClass: insuranceClass as (typeof UNDERWRITING_CLASSES)[number]["value"],
        variant: insuranceClass === "guarantee" ? variant : undefined,
        label: label.trim(),
        mandatory,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setLabel("");
      setMandatory(true);
      toast.success("Requirement template added.");
      load();
    });
  };

  const remove = (id: string) => {
    startTransition(async () => {
      const result = await deleteUnderwritingTemplateAction({ id });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Requirement template removed.");
      load();
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) load();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-1">
          <Settings2 className="h-4 w-4" />
          Checklist Settings
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Insurance Class → Requirements</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Insurance Class</Label>
              <Select value={insuranceClass} onValueChange={setInsuranceClass}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNDERWRITING_CLASSES.map((entry) => (
                    <SelectItem key={entry.value} value={entry.value}>
                      {entry.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {insuranceClass === "guarantee" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Request Type</Label>
                <Select value={variant} onValueChange={setVariant}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="quotation">Guarantee Quotation</SelectItem>
                    <SelectItem value="issuance">Guarantee Issuance</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="max-h-64 divide-y divide-border overflow-auto rounded-md border">
            {rows.map((template) => (
              <div
                key={template.id}
                className="flex items-center justify-between px-3 py-2 text-sm"
              >
                <span>{template.label}</span>
                <div className="flex items-center gap-2">
                  <Badge variant={template.mandatory ? "default" : "secondary"}>
                    {template.mandatory ? "Mandatory" : "Optional"}
                  </Badge>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => remove(template.id)}
                    disabled={isPending}
                    title="Remove template"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
            {rows.length === 0 && (
              <div className="p-3 text-sm text-muted-foreground">
                No requirements configured for this class.
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <Label className="text-xs">New Requirement</Label>
              <Input
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="e.g. Letter of Credit"
              />
            </div>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <Switch checked={mandatory} onCheckedChange={setMandatory} />
              Mandatory
            </label>
            <Button onClick={add} disabled={isPending}>
              Add
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
