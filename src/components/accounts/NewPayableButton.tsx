"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DateField } from "@/components/shared/DateField";
import { MoneyInput } from "@/components/shared/MoneyInput";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { createPayableAction } from "@/actions/accounts.actions";

const CATEGORIES = [
  { value: "commission", label: "Commission Payable" },
  { value: "b2b_commission", label: "B2B Commission Payable" },
  { value: "tax", label: "Tax Payable" },
  { value: "expense", label: "Expense Payable" },
  { value: "other", label: "Other Payable" },
] as const;

type PayableCategory = (typeof CATEGORIES)[number]["value"];

export function NewPayableButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [category, setCategory] = useState<PayableCategory>("other");
  const [payeeName, setPayeeName] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(format(new Date(), "yyyy-MM-dd"));

  const submit = () => {
    if (!(Number(amount) > 0)) {
      toast.error("Enter an amount greater than zero.");
      return;
    }
    startTransition(async () => {
      const result = await createPayableAction({
        category,
        payeeName: payeeName || undefined,
        description: description || undefined,
        originalAmount: amount,
        dueDate: dueDate || undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Payable added.");
      setOpen(false);
      setPayeeName("");
      setDescription("");
      setAmount("");
      setDueDate(format(new Date(), "yyyy-MM-dd"));
      setCategory("other");
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-1 h-4 w-4" />
          New Payable
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New Payable</DialogTitle>
          <DialogDescription>
            Manual ledger entry. Linked payables (expenses, tax, commissions) are created
            automatically by their source records.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Category</Label>
            <Select
              value={category}
              onValueChange={(value) => setCategory(value as PayableCategory)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((entry) => (
                  <SelectItem key={entry.value} value={entry.value}>
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Payee</Label>
            <Input
              value={payeeName}
              onChange={(event) => setPayeeName(event.target.value)}
              placeholder="Vendor / individual"
            />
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
            <Label className="text-xs">Due Date</Label>
            <DateField value={dueDate} onChange={setDueDate} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Description</Label>
            <Textarea
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isPending}>
            {isPending ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
