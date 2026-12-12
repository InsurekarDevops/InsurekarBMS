"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { BadgeCheck, CheckCircle2, XCircle, Send, FileText, Search, Filter } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  approveInvoiceAction,
  rejectInvoiceAction,
  markInvoiceSentAction,
  settleInvoiceAction,
} from "@/actions/invoices.actions";

interface Invoice {
  id: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string | null;
  totalAmount: string;
  notes: string | null;
  status: string;
  approvedAt: Date | null;
  rejectedAt: Date | null;
  sentAt: Date | null;
  rejectionReason: string | null;
  paidDate?: string | null;
  paymentReference?: string | null;
  clientId: string | null;
  clientName: string | null;
  clientCompany: string | null;
  dealNumber: string | null;
  dealId: string | null;
}

interface InvoiceApprovalsClientProps {
  initialInvoices: Invoice[];
  /** Admin and Management may approve/reject/mark sent; the page guard enforces it. */
  canApprove: boolean;
}

type ActionType = "approve" | "reject" | "send" | "settle";

export function InvoiceApprovalsClient({
  initialInvoices,
  canApprove,
}: InvoiceApprovalsClientProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [actionType, setActionType] = useState<ActionType | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [sentDate, setSentDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [paidDate, setPaidDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [paymentReference, setPaymentReference] = useState("");
  const [isPending, startTransition] = useTransition();

  const filteredInvoices = initialInvoices.filter((invoice) => {
    const matchesSearch =
      invoice.invoiceNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      invoice.clientName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      invoice.clientCompany?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      invoice.dealNumber?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === "all" || invoice.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const statusCounts = {
    draft: initialInvoices.filter((i) => i.status === "draft").length,
    pending: initialInvoices.filter((i) => i.status === "pending_approval").length,
    approved: initialInvoices.filter((i) => i.status === "approved").length,
    rejected: initialInvoices.filter((i) => i.status === "rejected").length,
    sent: initialInvoices.filter((i) => i.status === "sent").length,
    paid: initialInvoices.filter((i) => i.status === "paid").length,
  };

  const handleApprove = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setActionType("approve");
  };

  const handleReject = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setActionType("reject");
    setRejectionReason("");
  };

  const handleMarkSent = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setActionType("send");
    setSentDate(format(new Date(), "yyyy-MM-dd"));
  };

  const handleSettle = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setActionType("settle");
    setPaidDate(format(new Date(), "yyyy-MM-dd"));
    setPaymentReference("");
  };

  const handleConfirmAction = () => {
    if (!selectedInvoice || !actionType) return;

    startTransition(async () => {
      try {
        if (actionType === "approve") {
          const result = await approveInvoiceAction({
            invoiceId: selectedInvoice.id,
          });
          if (result.error) throw new Error(result.error);
          toast.success("Invoice approved successfully");
        } else if (actionType === "reject") {
          if (rejectionReason.trim().length < 10) {
            toast.error("Rejection reason must be at least 10 characters");
            return;
          }
          const result = await rejectInvoiceAction({
            invoiceId: selectedInvoice.id,
            rejectionReason,
          });
          if (result.error) throw new Error(result.error);
          toast.success("Invoice rejected");
        } else if (actionType === "send") {
          const result = await markInvoiceSentAction({
            invoiceId: selectedInvoice.id,
            sentDate,
          });
          if (result.error) throw new Error(result.error);
          toast.success("Invoice marked as sent");
        } else if (actionType === "settle") {
          if (!paymentReference.trim()) {
            toast.error("Payment reference is required");
            return;
          }
          const result = await settleInvoiceAction({
            invoiceId: selectedInvoice.id,
            paidDate,
            paymentReference,
          });
          if (result.error) throw new Error(result.error);
          toast.success("Invoice marked as paid");
        }

        setSelectedInvoice(null);
        setActionType(null);
        setRejectionReason("");
        setPaymentReference("");
        router.refresh();
      } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : "Operation failed");
      }
    });
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { label: string; className: string }> = {
      draft: { label: "Draft", className: "bg-muted text-foreground" },
      pending_approval: {
        label: "Pending",
        className: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
      },
      approved: {
        label: "Approved",
        className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
      },
      rejected: { label: "Rejected", className: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400" },
      sent: { label: "Sent", className: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400" },
      paid: { label: "Paid", className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400" },
    };

    const config = variants[status] || variants.draft;
    return (
      <Badge variant="secondary" className={config.className}>
        {config.label}
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Draft</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{statusCounts.draft}</div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Pending Approval</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{statusCounts.pending}</div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Approved</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{statusCounts.approved}</div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Rejected</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{statusCounts.rejected}</div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Sent</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{statusCounts.sent}</div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Paid</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{statusCounts.paid}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by invoice #, client, or deal..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-48">
            <Filter className="mr-2 h-4 w-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="pending_approval">Pending Approval</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
            <SelectItem value="sent">Sent</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Invoices Table */}
      <div className="rounded-lg border">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="px-4 py-3 text-left text-sm font-medium">Invoice #</th>
                <th className="px-4 py-3 text-left text-sm font-medium">Client</th>
                <th className="px-4 py-3 text-left text-sm font-medium">Deal #</th>
                <th className="px-4 py-3 text-left text-sm font-medium">Issue Date</th>
                <th className="px-4 py-3 text-right text-sm font-medium">Amount</th>
                <th className="px-4 py-3 text-left text-sm font-medium">Status</th>
                {canApprove && <th className="px-4 py-3 text-right text-sm font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td
                    colSpan={canApprove ? 7 : 6}
                    className="px-4 py-8 text-center text-sm text-muted-foreground"
                  >
                    No invoices found
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="font-medium">{invoice.invoiceNumber}</div>
                      {invoice.notes && (
                        <div className="text-xs text-muted-foreground">
                          {invoice.notes.slice(0, 50)}
                          {invoice.notes.length > 50 ? "..." : ""}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{invoice.clientName || "—"}</div>
                      {invoice.clientCompany && (
                        <div className="text-xs text-muted-foreground">{invoice.clientCompany}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-sm">
                      {invoice.dealId ? (
                        <Link
                          href={`/deals/${invoice.dealId}`}
                          className="text-primary hover:underline"
                        >
                          {invoice.dealNumber || "Open deal"}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm tabular-nums">
                      {format(new Date(invoice.issueDate), "dd MMM yyyy")}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {parseFloat(invoice.totalAmount).toLocaleString("en-PK", {
                        style: "currency",
                        currency: "PKR",
                        maximumFractionDigits: 0,
                      })}
                    </td>
                    <td className="px-4 py-3">
                      {getStatusBadge(invoice.status)}
                      {invoice.rejectionReason && (
                        <div className="mt-1 text-xs text-red-600 dark:text-red-400">{invoice.rejectionReason}</div>
                      )}
                      {invoice.status === "paid" && invoice.paidDate && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          Paid {format(new Date(invoice.paidDate), "dd MMM yyyy")}
                          {invoice.paymentReference ? ` · ${invoice.paymentReference}` : ""}
                        </div>
                      )}
                    </td>
                    {canApprove && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {invoice.status === "pending_approval" && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleApprove(invoice)}
                                className="h-8 w-8 p-0"
                                title="Approve"
                              >
                                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleReject(invoice)}
                                className="h-8 w-8 p-0"
                                title="Reject"
                              >
                                <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
                              </Button>
                            </>
                          )}
                          {invoice.status === "approved" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleMarkSent(invoice)}
                              className="h-8 w-8 p-0"
                              title="Mark as Sent"
                            >
                              <Send className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                            </Button>
                          )}
                          {(invoice.status === "approved" || invoice.status === "sent") && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleSettle(invoice)}
                              className="h-8 w-8 p-0"
                              title="Mark as Paid"
                            >
                              <BadgeCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 w-8 p-0"
                            title="Preview Invoice"
                          >
                            <FileText className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Action Dialog */}
      <Dialog
        open={!!selectedInvoice && !!actionType}
        onOpenChange={() => {
          setSelectedInvoice(null);
          setActionType(null);
          setRejectionReason("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {actionType === "approve"
                ? "Approve Invoice"
                : actionType === "reject"
                  ? "Reject Invoice"
                  : actionType === "settle"
                    ? "Mark Invoice as Paid"
                    : "Mark Invoice as Sent"}
            </DialogTitle>
            <DialogDescription>
              {selectedInvoice && (
                <span>
                  Invoice #{selectedInvoice.invoiceNumber} •{" "}
                  {selectedInvoice.clientName || "Unknown Client"}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          {actionType === "reject" && (
            <div className="space-y-3 py-4">
              <Label htmlFor="rejection-reason">
                Rejection Reason <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="rejection-reason"
                placeholder="Enter a detailed reason for rejecting this invoice..."
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                rows={4}
                className="resize-none"
              />
              <p className="text-xs text-muted-foreground">Minimum 10 characters required</p>
            </div>
          )}

          {actionType === "send" && (
            <div className="space-y-3 py-4">
              <Label htmlFor="sent-date">Sent Date</Label>
              <Input
                id="sent-date"
                type="date"
                value={sentDate}
                onChange={(e) => setSentDate(e.target.value)}
              />
            </div>
          )}

          {actionType === "settle" && (
            <div className="space-y-3 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="paid-date">Paid Date</Label>
                <Input
                  id="paid-date"
                  type="date"
                  value={paidDate}
                  onChange={(e) => setPaidDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="payment-reference">
                  Payment Reference <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="payment-reference"
                  placeholder="Bank cheque, transaction or receipt reference"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                This records the invoice lifecycle only. Cash movements are posted as payment
                receipts and allocated by the accounting triggers.
              </p>
            </div>
          )}

          {actionType === "approve" && (
            <div className="py-4 text-sm text-muted-foreground">
              Are you sure you want to approve this invoice? This action will mark the invoice as
              approved and ready to be sent to the client.
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setSelectedInvoice(null);
                setActionType(null);
                setRejectionReason("");
              }}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button onClick={handleConfirmAction} disabled={isPending}>
              {isPending
                ? "Processing..."
                : actionType === "approve"
                  ? "Approve"
                  : actionType === "reject"
                    ? "Reject"
                    : actionType === "settle"
                      ? "Mark as Paid"
                      : "Mark as Sent"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
