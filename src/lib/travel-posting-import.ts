import Decimal from "decimal.js";

/**
 * Normalisation for the Travel Posting bulk import.
 *
 * The New Deal form and the deal-detail card both accept an agent's workbook,
 * so the row-level rules live here (pure, unit-tested) instead of inside the
 * Server Action: blank lines are skipped rather than failing the sheet, zero
 * amounts are ignored, and a commission above 45% raises the approval flag
 * without changing any money figure.
 */

export type TravelPostingTransferMode =
  | "bank_transfer"
  | "cheque"
  | "cash"
  | "online"
  | "other";

export type TravelPostingPaymentDestination = "company" | "insurance_company";

export interface TravelPostingRowInput {
  travelAgent: string;
  srNo?: string | number | null;
  dateIssued?: string | null;
  agentName?: string | null;
  policyNumber?: string | null;
  premium: string;
  commissionPercentage: string;
  remarks?: string | null;
}

export interface TravelPostingTransferInput {
  transferDate: string;
  transferMode: TravelPostingTransferMode;
  transferRef?: string | null;
  bankName?: string | null;
  agent?: string | null;
  amount: string;
  remarks?: string | null;
  /** Where the money went; default `company` (receivable in Accounts). */
  paymentDestination?: TravelPostingPaymentDestination;
}

export interface NormalizedTravelPostingRow {
  travelAgent: string;
  srNo: number | null;
  dateIssued: string | null;
  agentName: string | null;
  policyNumber: string | null;
  /** 2dp, ready for `numeric(14,2)`. */
  premium: string;
  /** 4dp, ready for the stored commission precision. */
  commissionPercentage: string;
  commissionApproval: boolean;
  remarks: string | null;
}

export interface NormalizedTravelPostingTransfer {
  transferDate: string;
  transferMode: TravelPostingTransferMode;
  transferRef: string | null;
  bankName: string | null;
  agent: string | null;
  /** 2dp, ready for `numeric(14,2)`. */
  amount: string;
  remarks: string | null;
  paymentDestination: TravelPostingPaymentDestination;
}

export interface NormalizedTravelPostingImport {
  rows: NormalizedTravelPostingRow[];
  transfers: NormalizedTravelPostingTransfer[];
  /** Rows dropped for having no agent name / no positive transfer amount. */
  skipped: number;
  /** Sum of imported premiums, 2dp. */
  totalPremium: string;
}

/** 45% is the ceiling above which a travel commission needs sign-off. */
const TRAVEL_COMMISSION_APPROVAL_THRESHOLD = 45;

export function normalizeTravelPostingImport(input: {
  rows: TravelPostingRowInput[];
  transfers: TravelPostingTransferInput[];
}): NormalizedTravelPostingImport {
  const rows: NormalizedTravelPostingRow[] = [];
  for (const row of input.rows) {
    const travelAgent = (row.travelAgent ?? "").trim();
    if (!travelAgent) continue;
    const commissionPercentage = new Decimal(row.commissionPercentage || "0");
    const rawSr = row.srNo === null || row.srNo === undefined ? "" : String(row.srNo).trim();
    const srNo = /^\d+$/.test(rawSr) && Number(rawSr) > 0 ? Number(rawSr) : null;
    const dateIssued =
      typeof row.dateIssued === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.dateIssued)
        ? row.dateIssued
        : null;
    const agentName = (row.agentName ?? "").trim() || null;
    rows.push({
      travelAgent,
      srNo,
      dateIssued,
      agentName,
      policyNumber: row.policyNumber || null,
      premium: new Decimal(row.premium || "0").toFixed(2),
      commissionPercentage: commissionPercentage.toFixed(4),
      commissionApproval: commissionPercentage.gt(TRAVEL_COMMISSION_APPROVAL_THRESHOLD),
      remarks: row.remarks || null,
    });
  }

  const transfers: NormalizedTravelPostingTransfer[] = [];
  for (const transfer of input.transfers) {
    const amount = new Decimal(transfer.amount || "0");
    if (amount.lte(0)) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(transfer.transferDate)) continue;
    transfers.push({
      transferDate: transfer.transferDate,
      transferMode: transfer.transferMode,
      transferRef: transfer.transferRef || null,
      bankName: (transfer.bankName ?? "").trim() || null,
      agent: (transfer.agent ?? "").trim() || null,
      amount: amount.toFixed(2),
      remarks: transfer.remarks || null,
      paymentDestination: transfer.paymentDestination ?? "company",
    });
  }

  const totalPremium = rows.reduce(
    (acc, row) => acc.plus(row.premium),
    new Decimal(0),
  );

  return {
    rows,
    transfers,
    skipped: input.rows.length - rows.length + (input.transfers.length - transfers.length),
    totalPremium: totalPremium.toFixed(2),
  };
}
