"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Banknote, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MoneyInput } from "@/components/shared/MoneyInput";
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
import { recordReceivablePaymentAction } from "@/actions/accounts.actions";

const PAYMENT_METHODS = [
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "cash", label: "Cash" },
  { value: "cheque", label: "Cheque" },
  { value: "ibft", label: "IBFT" },
  { value: "online", label: "Online" },
  { value: "other", label: "Other" },
] as const;

type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];

export function RecordReceivablePaymentButton({
  receivableId,
  receivableNumber,
  outstanding,
}: {
  receivableId: string;
  receivableNumber: string;
  outstanding: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [amount, setAmount] = useState(outstanding);
  const [paymentDate, setPaymentDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [method, setMethod] = useState<PaymentMethod>("bank_transfer");
  const [transactionReference, setTransactionReference] = useState("");
  const [ibftReference, setIbftReference] = useState("");
  const [chequeNumber, setChequeNumber] = useState("");
  const [cashVoucherNumber, setCashVoucherNumber] = useState("");
  const [receivingBank, setReceivingBank] = useState("");
  const [receivingAccount, setReceivingAccount] = useState("");
  const [notes, setNotes] = useState("");

  const reset = () => {
    setAmount(outstanding);
    setPaymentDate(format(new Date(), "yyyy-MM-dd"));
    setMethod("bank_transfer");
    setTransactionReference("");
    setIbftReference("");
    setChequeNumber("");
    setCashVoucherNumber("");
    setReceivingBank("");
    setReceivingAccount("");
    setNotes("");
  };

  const submit = () => {
    startTransition(async () => {
      const result = await recordReceivablePaymentAction({
        receivableId,
        amount,
        paymentDate,
        paymentMethod: method,
        transactionReference: transactionReference || undefined,
        ibftReference: ibftReference || undefined,
        chequeNumber: chequeNumber || undefined,
        cashVoucherNumber: cashVoucherNumber || undefined,
        receivingBank: receivingBank || undefined,
        receivingAccount: receivingAccount || undefined,
        notes: notes || undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Payment recorded and allocated to instalments.");
      setOpen(false);
      reset();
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
          reset();
          setOpen(true);
        }}
        disabled={Number(outstanding) <= 0}
      >
        <Banknote className="h-3.5 w-3.5" />
        Record Payment
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ReceiptText className="h-4 w-4 text-muted-foreground" />
              Record Payment · {receivableNumber}
            </DialogTitle>
            <DialogDescription>
              Payments are allocated first-to-oldest across instalments and update the
              receivable balance automatically.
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
              <Label className="text-xs">
                Payment Date <span className="text-destructive">*</span>
              </Label>
              <Input
                type="date"
                value={paymentDate}
                onChange={(event) => setPaymentDate(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Method</Label>
              <Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((entry) => (
                    <SelectItem key={entry.value} value={entry.value}>
                      {entry.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Transaction Reference</Label>
              <Input
                value={transactionReference}
                onChange={(event) => setTransactionReference(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">IBFT Reference</Label>
              <Input
                value={ibftReference}
                onChange={(event) => setIbftReference(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Cheque No.</Label>
              <Input
                value={chequeNumber}
                onChange={(event) => setChequeNumber(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Cash Voucher No.</Label>
              <Input
                value={cashVoucherNumber}
                onChange={(event) => setCashVoucherNumber(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Receiving Bank</Label>
              <Input
                value={receivingBank}
                onChange={(event) => setReceivingBank(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Receiving Account</Label>
              <Input
                value={receivingAccount}
                onChange={(event) => setReceivingAccount(event.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Notes</Label>
              <Textarea
                rows={2}
                className="resize-none"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={isPending}>
              {isPending ? "Recording..." : "Record Payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
