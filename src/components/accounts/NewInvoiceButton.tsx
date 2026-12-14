"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { createInvoiceAction } from "@/actions/invoices.actions";

import { todayInKarachi } from "@/lib/notifications";
export interface InvoiceDealOption {
  id: string;
  dealNumber: string;
  clientName: string | null;
  clientFullName: string | null;
}

export function NewInvoiceButton({ deals }: { deals: InvoiceDealOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [dealId, setDealId] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(todayInKarachi());
  const [notes, setNotes] = useState("");

  const options = deals.map((deal) => ({
    value: deal.id,
    label: deal.dealNumber,
    sublabel: deal.clientName || deal.clientFullName || undefined,
  }));

  const submit = () => {
    if (!dealId) {
      toast.error("Select a deal first.");
      return;
    }
    startTransition(async () => {
      const result = await createInvoiceAction({
        dealId,
        amount,
        dueDate,
        notes: notes || undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`Invoice ${result.data?.invoiceNumber ?? ""} created for approval.`);
      setOpen(false);
      setDealId("");
      setAmount("");
      setNotes("");
      router.refresh();
    });
  };

  return (
    <>
      <Button className="gap-2" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> New Invoice
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>New Invoice</DialogTitle>
            <DialogDescription>
              Invoices are created against a deal&apos;s receivable and enter the approval queue.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">
                Deal <span className="text-destructive">*</span>
              </Label>
              <SearchableSelect
                options={options}
                value={dealId}
                onValueChange={setDealId}
                placeholder="Select deal..."
                searchPlaceholder="Search deal # or client..."
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Amount <span className="text-destructive">*</span>
              </Label>
              <Input
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Due Date <span className="text-destructive">*</span>
              </Label>
              <Input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Notes</Label>
              <Textarea
                rows={2}
                className="resize-none"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Optional note shown on the invoice list."
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={isPending}>
              {isPending ? "Creating..." : "Create Invoice"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
