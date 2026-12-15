"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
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
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { DateField } from "@/components/shared/DateField";
import { dealCorrectionFields, type DealCorrectionField } from "@/lib/deal-correction";
import { updateDealCorrectionAction } from "@/actions/deals.actions";

interface DealCorrectionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dealId: string;
  dealNumber: string;
  values: Record<string, string>;
  lookups: {
    companies: SearchableOption[];
    profiles: SearchableOption[];
  };
}

/**
 * Corrects the settlement / B2B / underwriting columns of a deal. The field
 * list comes from the schema catalog (src/lib/deal-correction.ts), so only
 * columns the database actually has — and that are safe to write — appear here.
 */
export function DealCorrectionDialog({
  open,
  onOpenChange,
  dealId,
  dealNumber,
  values,
  lookups,
}: DealCorrectionDialogProps) {
  const router = useRouter();
  const [form, setForm] = useState<Record<string, string>>(values);
  const [saving, setSaving] = useState(false);

  // Re-read the stored values each time the dialog is opened (the page may have
  // refreshed with corrected data since it was last shown).
  useEffect(() => {
    if (open) setForm(values);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (key: string, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const referenceOptions = (field: DealCorrectionField): SearchableOption[] => [
    { value: "__none__", label: "— None —" },
    ...(field.reference === "companies" ? lookups.companies : lookups.profiles),
  ];

  const handleSave = async () => {
    setSaving(true);
    const res = await updateDealCorrectionAction({ dealId, values: form });
    setSaving(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Deal record corrected.");
    onOpenChange(false);
    router.refresh();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setForm(values);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Correct Deal Record — {dealNumber}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Settlement, B2B and underwriting details. Premium, commission and dates
          are corrected through Edit Deal. Generated amounts are never editable.
        </p>
        <div className="grid grid-cols-1 gap-4 py-2 sm:grid-cols-2">
          {dealCorrectionFields.map((field) => (
            <div key={field.key} className="space-y-1.5">
              <Label htmlFor={`correction-${field.key}`} className="text-xs text-muted-foreground">
                {field.label}
              </Label>
              {field.type === "select" ? (
                <Select
                  value={form[field.key] || undefined}
                  onValueChange={(value) => set(field.key, value)}
                >
                  <SelectTrigger id={`correction-${field.key}`} className="h-9">
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {(field.options ?? []).map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : field.type === "date" ? (
                <DateField
                  value={form[field.key] ?? ""}
                  onChange={(value) => set(field.key, value)}
                />
              ) : field.type === "reference" ? (
                <SearchableSelect
                  options={referenceOptions(field)}
                  value={form[field.key] || undefined}
                  onValueChange={(value) => set(field.key, value === "__none__" ? "" : value)}
                  placeholder="Select"
                />
              ) : (
                <Input
                  id={`correction-${field.key}`}
                  value={form[field.key] ?? ""}
                  inputMode={field.type === "number" ? "decimal" : undefined}
                  onChange={(event) => set(field.key, event.target.value)}
                  className={field.type === "number" ? "text-right tabular-nums" : undefined}
                />
              )}
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save corrections"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
