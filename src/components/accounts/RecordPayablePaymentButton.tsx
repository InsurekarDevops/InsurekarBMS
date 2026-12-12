"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { HandCoins } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/shared/MoneyInput";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { recordPayablePaymentAction } from "@/actions/accounts.actions";

export function RecordPayablePaymentButton({
  payableId,
  payeeLabel,
  outstanding,
}: {
  payableId: string;
  payeeLabel: string;
  outstanding: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [amount, setAmount] = useState(outstanding);
  const [paymentDate, setPaymentDate] = useState(format(new Date(), "yyyy-MM-dd"));

  const submit = () => {
    startTransition(async () => {
      const result = await recordPayablePaymentAction({ payableId, amount, paymentDate });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Payable payment recorded.");
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="h-8 gap-1 text-xs"
        onClick={() => {
          setAmount(outstanding);
          setPaymentDate(format(new Date(), "yyyy-MM-dd"));
          setOpen(true);
        }}
        disabled={Number(outstanding) <= 0}
      >
        <HandCoins className="h-3.5 w-3.5" />
        Record Payment
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payable Payment</DialogTitle>
            <DialogDescription>
              {payeeLabel} · outstanding {outstanding}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              <Label className="text-xs">Payment Date</Label>
              <Input
                type="date"
                value={paymentDate}
                onChange={(event) => setPaymentDate(event.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={isPending}>
              {isPending ? "Saving..." : "Save Payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
