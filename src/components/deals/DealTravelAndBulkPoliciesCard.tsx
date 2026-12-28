"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  Check,
  Clock,
  Download,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import {
  addDealPolicyAction,
  addTravelPostingRowAction,
  addTravelTransferAction,
  approveTravelCommissionAction,
  deleteDealPolicyAction,
  deleteTravelPostingRowAction,
  deleteTravelTransferAction,
  importTravelPostingRowsAction,
  setTravelPostingSentStatusAction,
  updateTravelPostingHeaderAction,
  updateTravelPostingRowAction,
  updateTravelTransferAction,
} from "@/actions/travel-posting.actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fmtNum, fmtPKR, sanitizeMoneyInput } from "@/lib/format";
import { parseTravelWorkbook } from "@/lib/travel-import";
import {
  calculateTravelRowFinancials,
  isTravelPostingMatched,
  roundWholeRupees,
  summarizeTravelRows,
} from "@/lib/travel-posting-calc";
import { cn } from "@/lib/utils";
import type { TravelTransferMode } from "@/components/deals/TravelBulkPolicies";

import { todayInKarachi } from "@/lib/notifications";

export interface TravelRowItem {
  id: string;
  srNo?: string | number | null;
  travelAgent: string;
  dateIssued?: string | null;
  policyNumber: string | null;
  premium: string;
  commissionPercentage: string;
  payableOwn?: string | null;
  payableInsurance?: string | null;
  agentName?: string | null;
  commissionApproval: boolean;
  remarks: string | null;
}

export interface TravelTransferItem {
  id: string;
  transferDate: string;
  transferMode: string;
  transferRef: string | null;
  bankName?: string | null;
  agent?: string | null;
  amount: string;
  remarks: string | null;
  paymentDestination: string;
}

export interface TravelPostingHeaderItem {
  totalPolicyAmount: string;
  totalPostingAmount: string;
  postingFrom: string | null;
  postingTo: string | null;
  status: string;
}

export function travelDestinationLabel(destination: string): string {
  return destination === "insurance_company"
    ? "Paid directly to Insurance Company"
    : "Paid to Company (receivable)";
}

export interface DealPolicyItem {
  id: string;
  coverNoteNumber: string | null;
  policyNumber: string | null;
  remarks: string | null;
  grossPremium: string;
  netPremium: string;
}

interface RowDraft {
  srNo: string;
  travelAgent: string;
  dateIssued: string;
  policyNumber: string;
  premium: string;
  commissionPercentage: string;
  agentName: string;
  remarks: string;
}

interface TransferDraft {
  transferDate: string;
  transferMode: TravelTransferMode;
  transferRef: string;
  bankName: string;
  agent: string;
  amount: string;
  remarks: string;
  paymentDestination: "company" | "insurance_company";
}

const EMPTY_TRANSFER_MODES: Array<{ value: TravelTransferMode; label: string }> = [
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "cash", label: "Cash" },
  { value: "online", label: "Online" },
  { value: "other", label: "Other" },
];

function toDec(value: string | number | null | undefined): Decimal {
  try {
    const d = new Decimal(value ?? 0);
    return d.isFinite() ? d : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

function rowToDraft(row: TravelRowItem): RowDraft {
  return {
    srNo: row.srNo === null || row.srNo === undefined ? "" : String(row.srNo),
    travelAgent: row.travelAgent ?? "",
    dateIssued: row.dateIssued ? row.dateIssued.slice(0, 10) : "",
    policyNumber: row.policyNumber ?? "",
    premium: String(row.premium ?? "0"),
    commissionPercentage: String(row.commissionPercentage ?? "0"),
    agentName: row.agentName ?? "",
    remarks: row.remarks ?? "",
  };
}

function transferToDraft(t: TravelTransferItem): TransferDraft {
  const mode = EMPTY_TRANSFER_MODES.some((m) => m.value === t.transferMode)
    ? (t.transferMode as TravelTransferMode)
    : "bank_transfer";
  return {
    transferDate: t.transferDate ? t.transferDate.slice(0, 10) : "",
    transferMode: mode,
    transferRef: t.transferRef ?? "",
    bankName: t.bankName ?? "",
    agent: t.agent ?? "",
    amount: String(t.amount ?? "0"),
    remarks: t.remarks ?? "",
    paymentDestination:
      t.paymentDestination === "insurance_company" ? "insurance_company" : "company",
  };
}

function emptyNewRow(srNo: string): RowDraft {
  return {
    srNo,
    travelAgent: "",
    dateIssued: "",
    policyNumber: "",
    premium: "",
    commissionPercentage: "",
    agentName: "",
    remarks: "",
  };
}

function emptyNewTransfer(): TransferDraft {
  return {
    transferDate: todayInKarachi(),
    transferMode: "bank_transfer",
    transferRef: "",
    bankName: "",
    agent: "",
    amount: "",
    remarks: "",
    paymentDestination: "company",
  };
}

export function DealTravelAndBulkPoliciesCard({
  dealId,
  dealNetPremium,
  isTravel,
  showBulkPolicies = false,
  canManage,
  approvalRequired,
  travelPostingId = null,
  travelPostingSentStatus = "unsent",
  canManagePostingStatus = false,
  travelPostingHeader = null,
  travelRows,
  travelTransfers = [],
  policies,
}: {
  dealId: string;
  dealNetPremium: string;
  isTravel: boolean;
  showBulkPolicies?: boolean;
  canManage: boolean;
  approvalRequired: boolean;
  travelPostingId?: string | null;
  travelPostingSentStatus?: "sent" | "unsent";
  canManagePostingStatus?: boolean;
  travelPostingHeader?: TravelPostingHeaderItem | null;
  travelRows: TravelRowItem[];
  travelTransfers?: TravelTransferItem[];
  policies: DealPolicyItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [importing, setImporting] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Header draft
  const [headerDraft, setHeaderDraft] = useState(() => ({
    totalPolicyAmount: travelPostingHeader?.totalPolicyAmount ?? "0",
    totalPostingAmount: travelPostingHeader?.totalPostingAmount ?? "0",
    postingFrom: travelPostingHeader?.postingFrom ?? "",
    postingTo: travelPostingHeader?.postingTo ?? "",
  }));

  const headerPolicyAmount = travelPostingHeader?.totalPolicyAmount ?? "0";
  const headerPostingAmount = travelPostingHeader?.totalPostingAmount ?? "0";
  const headerFrom = travelPostingHeader?.postingFrom ?? "";
  const headerTo = travelPostingHeader?.postingTo ?? "";
  useEffect(() => {
    setHeaderDraft({
      totalPolicyAmount: headerPolicyAmount,
      totalPostingAmount: headerPostingAmount,
      postingFrom: headerFrom,
      postingTo: headerTo,
    });
  }, [headerPolicyAmount, headerPostingAmount, headerFrom, headerTo]);

  // Travel posting row drafts
  const [rowDrafts, setRowDrafts] = useState<Record<string, RowDraft>>(() =>
    Object.fromEntries(travelRows.map((r) => [r.id, rowToDraft(r)])),
  );
  useEffect(() => {
    setRowDrafts(Object.fromEntries(travelRows.map((r) => [r.id, rowToDraft(r)])));
  }, [travelRows]);

  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [addingRow, setAddingRow] = useState(false);
  const [newRowDraft, setNewRowDraft] = useState<RowDraft>(() => emptyNewRow("1"));

  // Transfer drafts
  const [transferDrafts, setTransferDrafts] = useState<Record<string, TransferDraft>>(
    () => Object.fromEntries(travelTransfers.map((t) => [t.id, transferToDraft(t)])),
  );
  useEffect(() => {
    setTransferDrafts(
      Object.fromEntries(travelTransfers.map((t) => [t.id, transferToDraft(t)])),
    );
  }, [travelTransfers]);

  const [editingTransferId, setEditingTransferId] = useState<string | null>(null);
  const [addingTransfer, setAddingTransfer] = useState(false);
  const [newTransferDraft, setNewTransferDraft] = useState<TransferDraft>(() =>
    emptyNewTransfer(),
  );

  // Bulk cover-note policy inputs
  const [coverNoteNumber, setCoverNoteNumber] = useState("");
  const [bulkPolicyNumber, setBulkPolicyNumber] = useState("");
  const [bulkRemarks, setBulkRemarks] = useState("");
  const [bulkGross, setBulkGross] = useState("");
  const [bulkNet, setBulkNet] = useState("");

  const rowEntries = travelRows.map((row) => {
    const draft = rowDrafts[row.id] ?? rowToDraft(row);
    const financials = calculateTravelRowFinancials({
      premium: draft.premium,
      commissionPercentage: draft.commissionPercentage,
      payableOwn: row.payableOwn,
      payableInsurance: row.payableInsurance,
    });
    return { row, draft, financials };
  });

  const rowTotals = summarizeTravelRows(
    rowEntries.map(({ row, draft }) => ({
      premium: draft.premium,
      commissionPercentage: draft.commissionPercentage,
      payableOwn: row.payableOwn,
      payableInsurance: row.payableInsurance,
    })),
  );

  const newRowFinancials = calculateTravelRowFinancials({
    premium: newRowDraft.premium,
    commissionPercentage: newRowDraft.commissionPercentage,
  });

  const transferTotal = travelTransfers.reduce(
    (acc, t) => acc.plus(toDec((transferDrafts[t.id] ?? transferToDraft(t)).amount)),
    new Decimal(0),
  );

  const savedPostingAmount = toDec(travelPostingHeader?.totalPostingAmount ?? "0");
  const roundedPayable = roundWholeRupees(rowTotals.payableOwn);
  const roundedPostingAmount = roundWholeRupees(savedPostingAmount);
  const matched =
    savedPostingAmount.gt(0) &&
    isTravelPostingMatched(rowTotals.payableOwn, transferTotal, savedPostingAmount);

  let postingStatusLabel = "Matched";
  let postingStatusOk = true;
  if (roundedPostingAmount.eq(0)) {
    postingStatusLabel = "Pending";
    postingStatusOk = false;
  } else if (roundedPayable.eq(roundedPostingAmount)) {
    postingStatusLabel = matched ? "Matched" : "Balanced (transfers pending)";
    postingStatusOk = matched;
  } else if (roundedPayable.gt(roundedPostingAmount)) {
    postingStatusLabel = `Excess ${fmtPKR(Number(roundedPayable.minus(roundedPostingAmount).toString()))}`;
    postingStatusOk = false;
  } else {
    postingStatusLabel = `Deficit ${fmtPKR(Number(roundedPostingAmount.minus(roundedPayable).toString()))}`;
    postingStatusOk = false;
  }

  const updateRowDraft = (id: string, patch: Partial<RowDraft>) =>
    setRowDrafts((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? rowToDraft(travelRows.find((r) => r.id === id)!)), ...patch },
    }));

  const updateTransferDraft = (id: string, patch: Partial<TransferDraft>) =>
    setTransferDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] ??
          transferToDraft(travelTransfers.find((t) => t.id === id)!)),
        ...patch,
      },
    }));

  const handleUpdateHeader = () => {
    startTransition(async () => {
      const res = await updateTravelPostingHeaderAction({
        dealId,
        totalPolicyAmount: headerDraft.totalPolicyAmount.trim() || "0",
        totalPostingAmount: headerDraft.totalPostingAmount.trim() || "0",
        postingFrom: headerDraft.postingFrom.trim() || null,
        postingTo: headerDraft.postingTo.trim() || null,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Travel posting header updated");
      router.refresh();
    });
  };

  const handleSaveRow = (rowId: string) => {
    const row = travelRows.find((r) => r.id === rowId);
    const draft = rowDrafts[rowId] ?? (row ? rowToDraft(row) : null);
    if (!row || !draft) return;
    if (!draft.travelAgent.trim() && !draft.agentName.trim()) {
      toast.error("Travel agent / passenger or agent name is required");
      return;
    }
    startTransition(async () => {
      const res = await updateTravelPostingRowAction({
        rowId: row.id,
        dealId,
        srNo: draft.srNo.trim() || null,
        travelAgent: draft.travelAgent.trim() || null,
        dateIssued: draft.dateIssued.trim() || null,
        policyNumber: draft.policyNumber.trim() || null,
        premium: draft.premium.trim() || "0",
        commissionPercentage: draft.commissionPercentage.trim() || "0",
        agentName: draft.agentName.trim() || null,
        remarks: draft.remarks.trim() || null,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Travel row updated");
      setEditingRowId(null);
      router.refresh();
    });
  };

  const handleCancelRow = (row: TravelRowItem) => {
    setRowDrafts((prev) => ({ ...prev, [row.id]: rowToDraft(row) }));
    setEditingRowId(null);
  };

  const handleDeleteRow = (rowId: string) => {
    startTransition(async () => {
      const res = await deleteTravelPostingRowAction({ rowId, dealId });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Travel row deleted");
      setEditingRowId((current) => (current === rowId ? null : current));
      router.refresh();
    });
  };

  const handleAddRow = () => {
    const nextSr = String(
      travelRows.reduce((max, r) => Math.max(max, Number(r.srNo) || 0), 0) + 1,
    );
    setNewRowDraft(emptyNewRow(nextSr));
    setAddingRow(true);
  };

  const handleCreateRow = () => {
    if (!newRowDraft.travelAgent.trim() && !newRowDraft.agentName.trim()) {
      toast.error("Travel agent / passenger or agent name is required");
      return;
    }
    startTransition(async () => {
      const res = await addTravelPostingRowAction({
        dealId,
        srNo: newRowDraft.srNo.trim() || null,
        travelAgent: newRowDraft.travelAgent.trim() || null,
        dateIssued: newRowDraft.dateIssued.trim() || null,
        policyNumber: newRowDraft.policyNumber.trim() || null,
        premium: newRowDraft.premium.trim() || "0",
        commissionPercentage: newRowDraft.commissionPercentage.trim() || "0",
        agentName: newRowDraft.agentName.trim() || null,
        remarks: newRowDraft.remarks.trim() || null,
      });
      if (res.error) {
        toast.error(res.error ?? "Failed to add travel row");
        return;
      }
      toast.success("Travel row added");
      setAddingRow(false);
      setNewRowDraft(emptyNewRow("1"));
      router.refresh();
    });
  };

  const handleSaveTransfer = (transferId: string) => {
    const transfer = travelTransfers.find((t) => t.id === transferId);
    const draft =
      transferDrafts[transferId] ?? (transfer ? transferToDraft(transfer) : null);
    if (!transfer || !draft) return;
    startTransition(async () => {
      const res = await updateTravelTransferAction({
        transferId: transfer.id,
        dealId,
        transferDate: draft.transferDate,
        transferMode: draft.transferMode,
        transferRef: draft.transferRef.trim() || null,
        bankName: draft.bankName.trim() || null,
        agent: draft.agent.trim() || null,
        amount: draft.amount.trim() || "0",
        remarks: draft.remarks.trim() || null,
        paymentDestination: draft.paymentDestination,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Transfer updated");
      setEditingTransferId(null);
      router.refresh();
    });
  };

  const handleCancelTransfer = (transfer: TravelTransferItem) => {
    setTransferDrafts((prev) => ({ ...prev, [transfer.id]: transferToDraft(transfer) }));
    setEditingTransferId(null);
  };

  const handleDeleteTransfer = (transferId: string) => {
    startTransition(async () => {
      const res = await deleteTravelTransferAction({ transferId, dealId });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Transfer deleted");
      setEditingTransferId((current) => (current === transferId ? null : current));
      router.refresh();
    });
  };

  const handleCreateTransfer = () => {
    startTransition(async () => {
      const res = await addTravelTransferAction({
        dealId,
        transferDate: newTransferDraft.transferDate,
        transferMode: newTransferDraft.transferMode,
        transferRef: newTransferDraft.transferRef.trim() || null,
        bankName: newTransferDraft.bankName.trim() || null,
        agent: newTransferDraft.agent.trim() || null,
        amount: newTransferDraft.amount.trim() || "0",
        remarks: newTransferDraft.remarks.trim() || null,
        paymentDestination: newTransferDraft.paymentDestination,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Transfer added");
      setAddingTransfer(false);
      setNewTransferDraft(emptyNewTransfer());
      router.refresh();
    });
  };

  /**
   * Bulk import straight onto the saved deal: the New Deal form already reads
   * an agent's workbook, and this reuses that exact parser so the same sheet
   * lands in Travel Posting without retyping it row by row.
   */
  const handleImportWorkbook = async (file: File) => {
    if (importing) return;
    setImporting(true);
    try {
      const result = parseTravelWorkbook(await file.arrayBuffer());
      if (result.error) {
        toast.error(result.error);
        return;
      }
      const res = await importTravelPostingRowsAction({
        dealId,
        rows: result.policies.map((row) => ({
          travelAgent: row.travelAgentName,
          srNo: row.serialNumber || null,
          dateIssued: row.policyIssueDate || null,
          policyNumber: row.policyNumber || null,
          premium: row.premium || "0",
          commissionPercentage: row.commissionPercentage || "0",
          remarks: null,
        })),
        transfers: result.transfers.map((transfer) => ({
          // Sheets commonly list transfers without a date; the row is still
          // real money, so it is booked on the import date rather than dropped.
          transferDate: transfer.transferDate || todayInKarachi(),
          transferMode: transfer.transferMode,
          transferRef: transfer.transferRef || null,
          amount: transfer.amount || "0",
          remarks: transfer.remarks || null,
          paymentDestination: transfer.paymentDestination,
        })),
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      const imported = res.data;
      const parts = [
        `${imported?.importedRows ?? 0} travel ${imported?.importedRows === 1 ? "row" : "rows"}`,
      ];
      if (imported?.importedTransfers) {
        parts.push(`${imported.importedTransfers} transfers`);
      }
      toast.success(
        `Imported ${parts.join(" and ")}${imported?.skipped ? ` (${imported.skipped} incomplete rows skipped)` : ""}.`,
      );
      router.refresh();
    } finally {
      setImporting(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      "Sr. No",
      "Travel Agent",
      "Date Issued",
      "Policy #",
      "Premium",
      "Comm %",
      "Comm Amt",
      "Payable to Own Company",
      "Payable to Insurance Co.",
      "Loading",
      "Agent Name",
      "Remarks",
    ];
    const lines = [
      header.join(","),
      ...rowEntries.map(({ draft, financials }) =>
        [
          draft.srNo,
          `"${draft.travelAgent.replace(/"/g, '""')}"`,
          draft.dateIssued,
          `"${draft.policyNumber.replace(/"/g, '""')}"`,
          financials.premium.toFixed(2),
          draft.commissionPercentage,
          financials.commissionAmount.toFixed(2),
          financials.payableOwn.toFixed(2),
          financials.payableInsurance.toFixed(2),
          financials.loading.toFixed(2),
          `"${draft.agentName.replace(/"/g, '""')}"`,
          `"${draft.remarks.replace(/"/g, '""')}"`,
        ].join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `travel-posting-${dealId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = () => {
    const rows = rowEntries.map(({ draft, financials }) => ({
      "Sr. No": draft.srNo,
      "Travel Agent": draft.travelAgent,
      "Date Issued": draft.dateIssued,
      "Policy #": draft.policyNumber,
      Premium: financials.premium.toNumber(),
      "Comm %": financials.commissionAmount.isFinite()
        ? draft.commissionPercentage
        : "",
      "Comm Amt": financials.commissionAmount.toNumber(),
      "Payable to Own Company": financials.payableOwn.toNumber(),
      "Payable to Insurance Co.": financials.payableInsurance.toNumber(),
      Loading: financials.loading.toNumber(),
      "Agent Name": draft.agentName,
      Remarks: draft.remarks,
    }));
    const transfers = travelTransfers.map((t, index) => {
      const d = transferDrafts[t.id] ?? transferToDraft(t);
      return {
        "Sr. No": index + 1,
        Date: d.transferDate,
        "Bank Name": d.bankName,
        Amount: toDec(d.amount).toNumber(),
        TID: d.transferRef,
        Agent: d.agent,
        "Agent Payment Destination": travelDestinationLabel(d.paymentDestination),
        Remarks: d.remarks,
      };
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Travel Posting");
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(transfers.length > 0 ? transfers : [{}]),
      "Amount Transfer Details",
    );
    XLSX.writeFile(wb, `travel-posting-${dealId}.xlsx`);
  };

  const handleAddPolicy = () => {
    startTransition(async () => {
      const res = await addDealPolicyAction({
        dealId,
        coverNoteNumber: coverNoteNumber.trim() || null,
        policyNumber: bulkPolicyNumber.trim() || null,
        remarks: bulkRemarks.trim() || null,
        grossPremium: bulkGross.trim() || "0",
        netPremium: bulkNet.trim() || "0",
      });
      if (res.error) {
        toast.error(res.error ?? "Failed to add policy");
        return;
      }
      toast.success("Cover note / policy added");
      setCoverNoteNumber("");
      setBulkPolicyNumber("");
      setBulkRemarks("");
      setBulkGross("");
      setBulkNet("");
      router.refresh();
    });
  };

  const rowInputClass = "h-8 text-xs";
  const readOnlyRowClass = "h-8 text-xs bg-muted/40";

  return (
    <div
      className={cn(
        "space-y-6",
        fullscreen && "fixed inset-0 z-50 overflow-y-auto bg-background p-4",
      )}
    >
      {isTravel && (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
            <div className="space-y-1">
              <CardTitle className="text-base">Travel Posting</CardTitle>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge
                  variant={postingStatusOk ? "secondary" : "destructive"}
                >
                  {postingStatusLabel}
                </Badge>
                {approvalRequired && (
                  <Badge variant="destructive">Commission &gt;45% Approval Required</Badge>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {canManage && approvalRequired && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await approveTravelCommissionAction({ dealId });
                      if (!res.error) {
                        toast.success("Travel commission approved");
                        router.refresh();
                      } else {
                        toast.error(res.error ?? "Failed to approve");
                      }
                    })
                  }
                >
                  Approve &gt;45%
                </Button>
              )}
              <label className="inline-flex items-center cursor-pointer">
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  disabled={isPending || importing}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void handleImportWorkbook(file);
                  }}
                />
                <span className="inline-flex items-center justify-center rounded-md border border-input bg-background px-3 h-8 text-xs font-medium hover:bg-accent hover:text-accent-foreground">
                  <Upload className="h-3.5 w-3.5 mr-1" />
                  {importing ? "Importing..." : "Import Excel"}
                </span>
              </label>
              <Button size="sm" variant="outline" onClick={handleExportCsv}>
                <Download className="h-3.5 w-3.5 mr-1" />
                Export CSV
              </Button>
              <Button size="sm" variant="outline" onClick={handleExportExcel}>
                <Download className="h-3.5 w-3.5 mr-1" />
                Export to Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                aria-label={fullscreen ? "Exit full screen" : "Full screen"}
                onClick={() => setFullscreen((v) => !v)}
              >
                {fullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Header fields */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 items-end">
              <div className="space-y-1">
                <Label className="text-xs">Posting Status</Label>
                <div className="flex items-center gap-1 h-8">
                  {travelPostingId && canManagePostingStatus ? (
                    <>
                      <Badge
                        variant={travelPostingSentStatus === "sent" ? "default" : "secondary"}
                        className="gap-1"
                      >
                        {travelPostingSentStatus === "sent" ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {travelPostingSentStatus === "sent" ? "Sent" : "Unsent"}
                      </Badge>
                      <Select
                        value={travelPostingSentStatus}
                        disabled={isPending}
                        onValueChange={(value) =>
                          startTransition(async () => {
                            const res = await setTravelPostingSentStatusAction({
                              postingId: travelPostingId,
                              sentStatus: value === "sent" ? "sent" : "unsent",
                            });
                            if (res.error) {
                              toast.error(res.error);
                              return;
                            }
                            toast.success(
                              value === "sent"
                                ? "Posting marked Sent"
                                : "Posting marked Unsent",
                            );
                            router.refresh();
                          })
                        }
                      >
                        <SelectTrigger
                          aria-label="Change posting status"
                          className="h-7 w-24 text-xs"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sent">Sent</SelectItem>
                          <SelectItem value="unsent">Unsent</SelectItem>
                        </SelectContent>
                      </Select>
                    </>
                  ) : (
                    <Badge variant="secondary" className="gap-1">
                      <Clock className="h-3 w-3" />
                      {travelPostingSentStatus === "sent" ? "Sent" : "Unsent"}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs" htmlFor="posting-total-policy">
                  Total Policy Amount
                </Label>
                <Input
                  id="posting-total-policy"
                  className={rowInputClass}
                  value={headerDraft.totalPolicyAmount}
                  onChange={(e) =>
                    setHeaderDraft((prev) => ({
                      ...prev,
                      totalPolicyAmount: sanitizeMoneyInput(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs" htmlFor="posting-total-posting">
                  Total Posting Amount
                </Label>
                <Input
                  id="posting-total-posting"
                  className={rowInputClass}
                  value={headerDraft.totalPostingAmount}
                  onChange={(e) =>
                    setHeaderDraft((prev) => ({
                      ...prev,
                      totalPostingAmount: sanitizeMoneyInput(e.target.value),
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs" htmlFor="posting-from">
                  Posting From
                </Label>
                <Input
                  id="posting-from"
                  type="date"
                  className={rowInputClass}
                  value={headerDraft.postingFrom}
                  onChange={(e) =>
                    setHeaderDraft((prev) => ({ ...prev, postingFrom: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs" htmlFor="posting-to">
                  Posting To
                </Label>
                <Input
                  id="posting-to"
                  type="date"
                  className={rowInputClass}
                  value={headerDraft.postingTo}
                  onChange={(e) =>
                    setHeaderDraft((prev) => ({ ...prev, postingTo: e.target.value }))
                  }
                />
              </div>
              <div>
                <Button
                  size="sm"
                  className="w-full"
                  disabled={isPending}
                  onClick={handleUpdateHeader}
                >
                  Update Header
                </Button>
              </div>
            </div>

            {/* Travel posting rows */}
            {(travelRows.length > 0 || addingRow) && (
              <div className="border rounded-md max-h-[60vh] overflow-auto">
                <table className="w-full text-xs min-w-[1280px]">
                  <thead className="sticky top-0 z-20 bg-muted">
                    <tr>
                      {[
                        { label: "#", cls: "w-12 text-left" },
                        { label: "Travel Agent", cls: "min-w-[180px] text-left" },
                        { label: "Issue Date", cls: "w-[120px] text-left" },
                        { label: "Policy #", cls: "w-[120px] text-left" },
                        { label: "Premium", cls: "w-[95px] text-right" },
                        { label: "Comm %", cls: "w-[72px] text-right" },
                        { label: "Comm Amt", cls: "w-[95px] text-right" },
                        { label: "Payable (Own)", cls: "w-[100px] text-right" },
                        { label: "Payable (Ins.)", cls: "w-[105px] text-right" },
                        { label: "Agent Name", cls: "min-w-[180px] text-left" },
                        { label: "Remarks", cls: "min-w-[200px] text-left" },
                        { label: "Act", cls: "w-14 text-right" },
                      ].map(({ label, cls }) => (
                        <th
                          key={label}
                          className={cn(
                            "p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap",
                            cls,
                          )}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rowEntries.map(({ row, draft, financials }) => {
                      const editing = editingRowId === row.id;
                      return (
                        <tr key={row.id} className="border-t align-top">
                          <td className="p-2 w-16">
                            <Input
                              aria-label="Sr. No"
                              className={editing ? rowInputClass : readOnlyRowClass}
                              value={draft.srNo}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateRowDraft(row.id, {
                                  srNo: e.target.value.replace(/[^\d]/g, ""),
                                })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[130px]">
                            <Input
                              aria-label="Travel Agent"
                              className={editing ? rowInputClass : readOnlyRowClass}
                              value={draft.travelAgent}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateRowDraft(row.id, { travelAgent: e.target.value })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[130px]">
                            <Input
                              aria-label="Date Issued"
                              type="date"
                              className={editing ? rowInputClass : readOnlyRowClass}
                              value={draft.dateIssued}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateRowDraft(row.id, { dateIssued: e.target.value })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[100px]">
                            <Input
                              aria-label="Policy #"
                              className={editing ? rowInputClass : readOnlyRowClass}
                              value={draft.policyNumber}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateRowDraft(row.id, { policyNumber: e.target.value })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[100px]">
                            <Input
                              aria-label="Premium"
                              className={cn(
                                editing ? rowInputClass : readOnlyRowClass,
                                "text-right tabular-nums",
                              )}
                              value={draft.premium}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateRowDraft(row.id, {
                                  premium: sanitizeMoneyInput(e.target.value),
                                })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[90px]">
                            <div className="flex items-center gap-1">
                              <Input
                                aria-label="Commission %"
                                className={cn(
                                  editing ? rowInputClass : readOnlyRowClass,
                                  "text-right tabular-nums",
                                )}
                                value={draft.commissionPercentage}
                                readOnly={!editing}
                                onChange={(e) =>
                                  updateRowDraft(row.id, {
                                    commissionPercentage: sanitizeMoneyInput(e.target.value),
                                  })
                                }
                              />
                              {row.commissionApproval && (
                                <Badge variant="destructive" className="text-[10px] px-1">
                                  &gt;45%
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="p-2 min-w-[100px]">
                            <Input
                              aria-label="Commission Amount"
                              readOnly
                              className="h-8 text-xs text-right tabular-nums bg-muted/40"
                              value={fmtNum(financials.commissionAmount.toNumber())}
                            />
                          </td>
                          <td className="p-2 min-w-[120px]">
                            <Input
                              aria-label="Payable to Own Company"
                              readOnly
                              className="h-8 text-xs text-right tabular-nums bg-muted/40"
                              value={fmtNum(financials.payableOwn.toNumber())}
                            />
                          </td>
                          <td className="p-2 min-w-[150px]">
                            <Input
                              aria-label="Payable to Insurance Co."
                              readOnly
                              className="h-8 text-xs text-right tabular-nums bg-muted/40"
                              value={fmtNum(financials.payableInsurance.toNumber())}
                            />
                            <div className="text-[11px] text-muted-foreground mt-0.5 text-right">
                              Loading: {fmtPKR(financials.loading.toNumber())}
                            </div>
                          </td>
                          <td className="p-2 min-w-[120px]">
                            <Input
                              aria-label="Agent Name"
                              className={editing ? rowInputClass : readOnlyRowClass}
                              value={draft.agentName}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateRowDraft(row.id, { agentName: e.target.value })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[130px]">
                            <Input
                              aria-label="Remarks"
                              className={editing ? rowInputClass : readOnlyRowClass}
                              value={draft.remarks}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateRowDraft(row.id, { remarks: e.target.value })
                              }
                            />
                          </td>
                          <td className="p-2">
                            <div className="flex items-center justify-end gap-1">
                              {editing ? (
                                <>
                                  <Button
                                    size="icon"
                                    aria-label="Save travel row"
                                    className="h-7 w-7"
                                    disabled={isPending}
                                    onClick={() => handleSaveRow(row.id)}
                                  >
                                    <Save className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    aria-label="Cancel edit"
                                    className="h-7 w-7"
                                    disabled={isPending}
                                    onClick={() => handleCancelRow(row)}
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Edit travel row"
                                  className="h-7 w-7"
                                  disabled={isPending}
                                  onClick={() => setEditingRowId(row.id)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              <Button
                                size="icon"
                                aria-label="Delete travel row"
                                variant="ghost"
                                className="h-7 w-7"
                                disabled={isPending}
                                onClick={() => handleDeleteRow(row.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {addingRow && (
                      <tr className="border-t align-top bg-muted/20">
                        <td className="p-2 w-16">
                          <Input
                            aria-label="New Sr. No"
                            className={rowInputClass}
                            value={newRowDraft.srNo}
                            onChange={(e) =>
                              setNewRowDraft((prev) => ({
                                ...prev,
                                srNo: e.target.value.replace(/[^\d]/g, ""),
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[130px]">
                          <Input
                            aria-label="New Travel Agent"
                            placeholder="Travel Agent / Passenger"
                            className={rowInputClass}
                            value={newRowDraft.travelAgent}
                            onChange={(e) =>
                              setNewRowDraft((prev) => ({
                                ...prev,
                                travelAgent: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[130px]">
                          <Input
                            aria-label="New Date Issued"
                            type="date"
                            className={rowInputClass}
                            value={newRowDraft.dateIssued}
                            onChange={(e) =>
                              setNewRowDraft((prev) => ({
                                ...prev,
                                dateIssued: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[100px]">
                          <Input
                            aria-label="New Policy #"
                            placeholder="Policy #"
                            className={rowInputClass}
                            value={newRowDraft.policyNumber}
                            onChange={(e) =>
                              setNewRowDraft((prev) => ({
                                ...prev,
                                policyNumber: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[100px]">
                          <Input
                            aria-label="New Premium"
                            placeholder="Premium"
                            className={cn(rowInputClass, "text-right tabular-nums")}
                            value={newRowDraft.premium}
                            onChange={(e) =>
                              setNewRowDraft((prev) => ({
                                ...prev,
                                premium: sanitizeMoneyInput(e.target.value),
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[90px]">
                          <Input
                            aria-label="New Commission %"
                            placeholder="Comm %"
                            className={cn(rowInputClass, "text-right tabular-nums")}
                            value={newRowDraft.commissionPercentage}
                            onChange={(e) =>
                              setNewRowDraft((prev) => ({
                                ...prev,
                                commissionPercentage: sanitizeMoneyInput(e.target.value),
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[100px]">
                          <Input
                            aria-label="New Commission Amount"
                            readOnly
                            className="h-8 text-xs text-right tabular-nums bg-muted/40"
                            value={fmtNum(newRowFinancials.commissionAmount.toNumber())}
                          />
                        </td>
                        <td className="p-2 min-w-[120px]">
                          <Input
                            aria-label="New Payable to Own Company"
                            readOnly
                            className="h-8 text-xs text-right tabular-nums bg-muted/40"
                            value={fmtNum(newRowFinancials.payableOwn.toNumber())}
                          />
                        </td>
                        <td className="p-2 min-w-[150px]">
                          <Input
                            aria-label="New Payable to Insurance Co."
                            readOnly
                            className="h-8 text-xs text-right tabular-nums bg-muted/40"
                            value={fmtNum(newRowFinancials.payableInsurance.toNumber())}
                          />
                          <div className="text-[11px] text-muted-foreground mt-0.5 text-right">
                            Loading: {fmtPKR(newRowFinancials.loading.toNumber())}
                          </div>
                        </td>
                        <td className="p-2 min-w-[120px]">
                          <Input
                            aria-label="New Agent Name"
                            placeholder="Agent Name"
                            className={rowInputClass}
                            value={newRowDraft.agentName}
                            onChange={(e) =>
                              setNewRowDraft((prev) => ({
                                ...prev,
                                agentName: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[130px]">
                          <Input
                            aria-label="New Remarks"
                            placeholder="Remarks"
                            className={rowInputClass}
                            value={newRowDraft.remarks}
                            onChange={(e) =>
                              setNewRowDraft((prev) => ({
                                ...prev,
                                remarks: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td className="p-2">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="icon"
                              aria-label="Save new travel row"
                              className="h-7 w-7"
                              disabled={isPending}
                              onClick={handleCreateRow}
                            >
                              <Save className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Cancel new travel row"
                              className="h-7 w-7"
                              disabled={isPending}
                              onClick={() => setAddingRow(false)}
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {travelRows.length > 0 && (
                    <tfoot>
                      <tr className="border-t bg-muted/50 font-semibold">
                        <td colSpan={4} className="p-2 text-right">
                          Totals
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          {fmtNum(rowTotals.premium.toNumber())}
                        </td>
                        <td className="p-2" />
                        <td className="p-2 text-right tabular-nums">
                          {fmtNum(rowTotals.commissionAmount.toNumber())}
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          {fmtNum(rowTotals.payableOwn.toNumber())}
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          <div>{fmtNum(rowTotals.payableInsurance.toNumber())}</div>
                          <div className="text-[11px] font-normal text-muted-foreground">
                            Loading: {fmtPKR(rowTotals.loading.toNumber())}
                          </div>
                        </td>
                        <td colSpan={3} className="p-2" />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={isPending || addingRow}
                onClick={handleAddRow}
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add Row
              </Button>
              {travelRows.length === 0 && !addingRow && (
                <span className="text-xs text-muted-foreground">
                  No travel posting rows yet.
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {isTravel && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base">Amount Transfer Details</CardTitle>
              <Badge variant={matched ? "secondary" : "default"}>
                Transferred: {fmtPKR(Number(transferTotal.toFixed(2)))}
              </Badge>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={isPending || addingTransfer}
              onClick={() => {
                setNewTransferDraft(emptyNewTransfer());
                setAddingTransfer(true);
              }}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Add Transfer
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {(travelTransfers.length > 0 || addingTransfer) && (
              <div className="border rounded-md max-h-[50vh] overflow-auto">
                <table className="w-full text-xs min-w-[980px]">
                  <thead className="sticky top-0 z-20 bg-muted">
                    <tr>
                      {[
                        "Sr. No",
                        "Date",
                        "Bank Name",
                        "Amount",
                        "TID",
                        "Agent",
                        "Agent Payment Destination",
                        "Actions",
                      ].map((label, i) => (
                        <th
                          key={label}
                          className={cn(
                            "p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap",
                            i === 3 || i === 7 ? "text-right" : "text-left",
                          )}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {travelTransfers.map((t, index) => {
                      const draft = transferDrafts[t.id] ?? transferToDraft(t);
                      const editing = editingTransferId === t.id;
                      const inputCls = editing ? rowInputClass : readOnlyRowClass;
                      return (
                        <tr key={t.id} className="border-t align-top">
                          <td className="p-2 w-14 tabular-nums">{index + 1}</td>
                          <td className="p-2 min-w-[130px]">
                            <Input
                              aria-label="Transfer Date"
                              type="date"
                              className={inputCls}
                              value={draft.transferDate}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateTransferDraft(t.id, { transferDate: e.target.value })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[140px]">
                            <Input
                              aria-label="Bank Name"
                              className={inputCls}
                              value={draft.bankName}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateTransferDraft(t.id, { bankName: e.target.value })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[110px]">
                            <Input
                              aria-label="Transfer Amount"
                              className={cn(inputCls, "text-right tabular-nums")}
                              value={draft.amount}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateTransferDraft(t.id, {
                                  amount: sanitizeMoneyInput(e.target.value),
                                })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[100px]">
                            <Input
                              aria-label="TID"
                              className={inputCls}
                              value={draft.transferRef}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateTransferDraft(t.id, { transferRef: e.target.value })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[130px]">
                            <Input
                              aria-label="Agent"
                              className={inputCls}
                              value={draft.agent}
                              readOnly={!editing}
                              onChange={(e) =>
                                updateTransferDraft(t.id, { agent: e.target.value })
                              }
                            />
                          </td>
                          <td className="p-2 min-w-[210px]">
                            <Select
                              value={draft.paymentDestination}
                              disabled={!editing}
                              onValueChange={(value) =>
                                updateTransferDraft(t.id, {
                                  paymentDestination:
                                    value === "insurance_company"
                                      ? "insurance_company"
                                      : "company",
                                })
                              }
                            >
                              <SelectTrigger
                                aria-label="Agent Payment Destination"
                                className={cn("h-8 text-xs", !editing && "bg-muted/40")}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="company">
                                  {travelDestinationLabel("company")}
                                </SelectItem>
                                <SelectItem value="insurance_company">
                                  {travelDestinationLabel("insurance_company")}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </td>
                          <td className="p-2">
                            <div className="flex items-center justify-end gap-1">
                              {editing ? (
                                <>
                                  <Button
                                    size="icon"
                                    aria-label="Save transfer"
                                    className="h-7 w-7"
                                    disabled={isPending}
                                    onClick={() => handleSaveTransfer(t.id)}
                                  >
                                    <Save className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    aria-label="Cancel transfer edit"
                                    className="h-7 w-7"
                                    disabled={isPending}
                                    onClick={() => handleCancelTransfer(t)}
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Edit transfer"
                                  className="h-7 w-7"
                                  disabled={isPending}
                                  onClick={() => setEditingTransferId(t.id)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              <Button
                                size="icon"
                                aria-label="Delete travel transfer"
                                variant="ghost"
                                className="h-7 w-7"
                                disabled={isPending}
                                onClick={() => handleDeleteTransfer(t.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {addingTransfer && (
                      <tr className="border-t align-top bg-muted/20">
                        <td className="p-2 w-14 tabular-nums">
                          {travelTransfers.length + 1}
                        </td>
                        <td className="p-2 min-w-[130px]">
                          <Input
                            aria-label="New Transfer Date"
                            type="date"
                            className={rowInputClass}
                            value={newTransferDraft.transferDate}
                            onChange={(e) =>
                              setNewTransferDraft((prev) => ({
                                ...prev,
                                transferDate: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[140px]">
                          <Input
                            aria-label="New Bank Name"
                            placeholder="Bank Name"
                            className={rowInputClass}
                            value={newTransferDraft.bankName}
                            onChange={(e) =>
                              setNewTransferDraft((prev) => ({
                                ...prev,
                                bankName: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[110px]">
                          <Input
                            aria-label="New Transfer Amount"
                            placeholder="Amount"
                            className={cn(rowInputClass, "text-right tabular-nums")}
                            value={newTransferDraft.amount}
                            onChange={(e) =>
                              setNewTransferDraft((prev) => ({
                                ...prev,
                                amount: sanitizeMoneyInput(e.target.value),
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[100px]">
                          <Input
                            aria-label="New TID"
                            placeholder="TID"
                            className={rowInputClass}
                            value={newTransferDraft.transferRef}
                            onChange={(e) =>
                              setNewTransferDraft((prev) => ({
                                ...prev,
                                transferRef: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[130px]">
                          <Input
                            aria-label="New Agent"
                            placeholder="Agent"
                            className={rowInputClass}
                            value={newTransferDraft.agent}
                            onChange={(e) =>
                              setNewTransferDraft((prev) => ({
                                ...prev,
                                agent: e.target.value,
                              }))
                            }
                          />
                        </td>
                        <td className="p-2 min-w-[210px]">
                          <Select
                            value={newTransferDraft.paymentDestination}
                            onValueChange={(value) =>
                              setNewTransferDraft((prev) => ({
                                ...prev,
                                paymentDestination:
                                  value === "insurance_company"
                                    ? "insurance_company"
                                    : "company",
                              }))
                            }
                          >
                            <SelectTrigger
                              aria-label="New Agent Payment Destination"
                              className="h-8 text-xs"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="company">
                                {travelDestinationLabel("company")}
                              </SelectItem>
                              <SelectItem value="insurance_company">
                                {travelDestinationLabel("insurance_company")}
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-2">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="icon"
                              aria-label="Save new transfer"
                              className="h-7 w-7"
                              disabled={isPending}
                              onClick={handleCreateTransfer}
                            >
                              <Save className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Cancel new transfer"
                              className="h-7 w-7"
                              disabled={isPending}
                              onClick={() => setAddingTransfer(false)}
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {travelTransfers.length > 0 && (
                    <tfoot>
                      <tr className="border-t bg-muted/50 font-semibold">
                        <td colSpan={3} className="p-2 text-right">
                          Total Transferred
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          {fmtNum(transferTotal.toNumber())}
                        </td>
                        <td colSpan={4} className="p-2" />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
            {travelTransfers.length === 0 && !addingTransfer && (
              <p className="text-xs text-muted-foreground">
                No transfers recorded yet. Use Add Transfer to record money sent to the
                company or directly to the insurance company.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {showBulkPolicies && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Bulk Cover Note &amp; Policy Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <Input
                placeholder="Cover Note #"
                value={coverNoteNumber}
                onChange={(e) => setCoverNoteNumber(e.target.value)}
              />
              <Input
                placeholder="Policy #"
                value={bulkPolicyNumber}
                onChange={(e) => setBulkPolicyNumber(e.target.value)}
              />
              <Input
                placeholder="Remarks"
                value={bulkRemarks}
                onChange={(e) => setBulkRemarks(e.target.value)}
              />
              <Input
                placeholder="Gross Premium"
                value={bulkGross}
                onChange={(e) => setBulkGross(sanitizeMoneyInput(e.target.value))}
              />
              <div className="flex gap-1">
                <Input
                  placeholder="Net Premium"
                  value={bulkNet}
                  onChange={(e) => setBulkNet(sanitizeMoneyInput(e.target.value))}
                />
                <Button
                  size="icon"
                  aria-label="Add policy"
                  disabled={isPending}
                  onClick={handleAddPolicy}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {policies.length > 0 && (
              <div className="border rounded-md overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Cover Note #
                      </th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Policy #
                      </th>
                      <th className="text-left p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Remarks
                      </th>
                      <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Gross
                      </th>
                      <th className="text-right p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Net
                      </th>
                      <th className="p-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground" />
                    </tr>
                  </thead>
                  <tbody>
                    {policies.map((p) => (
                      <tr key={p.id} className="border-t">
                        <td className="p-2">{p.coverNoteNumber ?? "—"}</td>
                        <td className="p-2">{p.policyNumber ?? "—"}</td>
                        <td className="p-2">{p.remarks ?? "—"}</td>
                        <td className="p-2 text-right">{fmtPKR(Number(p.grossPremium))}</td>
                        <td className="p-2 text-right">{fmtPKR(Number(p.netPremium))}</td>
                        <td className="p-2 text-right">
                          <Button
                            size="icon"
                            aria-label="Delete policy"
                            variant="ghost"
                            className="h-6 w-6"
                            disabled={isPending}
                            onClick={() =>
                              startTransition(async () => {
                                const res = await deleteDealPolicyAction({
                                  policyId: p.id,
                                  dealId,
                                });
                                if (res.error) {
                                  toast.error(res.error);
                                  return;
                                }
                                router.refresh();
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
