"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Receipt } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { recordTaxPaymentAction } from "@/actions/accounts.actions";

export function RecordTaxPaymentButton({
  taxRecordId,
  taxType,
  outstanding,
}: {
  taxRecordId: string;
  taxType: string;
  outstanding: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [amount, setAmount] = useState(outstanding);

  const submit = () => {
    startTransition(async () => {
      const result = await recordTaxPaymentAction({ taxRecordId, amount });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Tax payment recorded.");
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
          setOpen(true);
        }}
        disabled={Number(outstanding) <= 0}
      >
        <Receipt className="h-3.5 w-3.5" />
        Record Payment
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Record Tax Payment</DialogTitle>
            <DialogDescription className="uppercase">
              {taxType} · outstanding {outstanding}
            </DialogDescription>
          </DialogHeader>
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
