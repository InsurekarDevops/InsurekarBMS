export interface FullDealExportColumn {
  header: string;
  key: string;
  width?: number;
}

export interface FullDealExportInput {
  dealNumber: string;
  dealType?: string | null;
  policyMode?: string | null;
  policyType?: string | null;
  policyNumber?: string | null;
  coverNoteNumber?: string | null;
  clientName?: string | null;
  insuranceTypeName?: string | null;
  companyName?: string | null;
  stageName?: string | null;
  sourceName?: string | null;
  doName?: string | null;
  teamName?: string | null;
  city?: string | null;
  dealDate?: string | null;
  wonDate?: string | null;
  policyStartDate?: string | null;
  policyEndDate?: string | null;
  renewalDate?: string | null;
  grossPremium?: string | number | null;
  netPremium?: string | number | null;
  underwrittenPremium?: string | number | null;
  loading?: string | number | null;
  basePercentage?: string | number | null;
  taggedPremiumPercentage?: string | number | null;
  taggedPremium?: string | number | null;
  commissionPercentage?: string | number | null;
  commissionBeforeTax?: string | number | null;
  commissionTax?: string | number | null;
  commissionAfterTax?: string | number | null;
  marketingBudgetPercentage?: string | number | null;
  marketingBeforeTax?: string | number | null;
  marketingTax?: string | number | null;
  marketingAfterTax?: string | number | null;
  b2bCommissionType?: string | null;
  b2bCommission?: string | number | null;
  b2bTakerName?: string | null;
  totalIncome?: string | number | null;
  incomePercentage?: string | number | null;
  paymentDestination?: string | null;
  paymentSchedule?: string | null;
  paymentMode?: string | null;
  paymentReceiveDate?: string | null;
  transactionReference?: string | null;
  paymentRemarks?: string | null;
  lostReason?: string | null;
  notes?: string | null;
  createdAt?: string | null;
}

export const FULL_DEAL_EXPORT_COLUMNS: FullDealExportColumn[] = [
  { header: "Deal #", key: "dealNumber", width: 16 },
  { header: "Month", key: "dealMonth", width: 16 },
  { header: "Deal Type", key: "dealType", width: 14 },
  { header: "Conventional / Takaful", key: "policyMode", width: 20 },
  { header: "Policy Type", key: "policyType", width: 14 },
  { header: "Policy Number", key: "policyNumber", width: 20 },
  { header: "Cover Note #", key: "coverNoteNumber", width: 18 },
  { header: "Client", key: "clientName", width: 26 },
  { header: "Product / Insurance Type", key: "insuranceTypeName", width: 22 },
  { header: "Insurance Company", key: "companyName", width: 24 },
  { header: "Stage", key: "stageName", width: 18 },
  { header: "Lead Source", key: "sourceName", width: 18 },
  { header: "Assigned DO", key: "doName", width: 22 },
  { header: "Team", key: "teamName", width: 18 },
  { header: "City", key: "city", width: 16 },
  { header: "Deal Date", key: "dealDate", width: 14 },
  { header: "Won Date", key: "wonDate", width: 14 },
  { header: "Policy Start Date", key: "policyStartDate", width: 16 },
  { header: "Policy End Date", key: "policyEndDate", width: 16 },
  { header: "Renewal Date", key: "renewalDate", width: 14 },
  { header: "Gross Premium (PKR)", key: "grossPremium", width: 18 },
  { header: "Net Premium (PKR)", key: "netPremium", width: 18 },
  { header: "Underwritten Premium (PKR)", key: "underwrittenPremium", width: 22 },
  { header: "Loading (PKR)", key: "loading", width: 16 },
  { header: "Base %", key: "basePercentage", width: 12 },
  { header: "Tagged Premium %", key: "taggedPremiumPercentage", width: 18 },
  { header: "Tagged Premium (PKR)", key: "taggedPremium", width: 20 },
  { header: "Commission %", key: "commissionPercentage", width: 14 },
  { header: "Commission Before Tax (PKR)", key: "commissionBeforeTax", width: 22 },
  { header: "Commission Tax (PKR)", key: "commissionTax", width: 20 },
  { header: "Commission After Tax (PKR)", key: "commissionAfterTax", width: 22 },
  { header: "Marketing Budget %", key: "marketingBudgetPercentage", width: 18 },
  { header: "Marketing Before Tax (PKR)", key: "marketingBeforeTax", width: 22 },
  { header: "Marketing Tax (PKR)", key: "marketingTax", width: 18 },
  { header: "Marketing After Tax (PKR)", key: "marketingAfterTax", width: 22 },
  { header: "B2B Commission Type", key: "b2bCommissionType", width: 18 },
  { header: "B2B Commission (PKR)", key: "b2bCommission", width: 20 },
  { header: "B2B Taker", key: "b2bTakerName", width: 20 },
  { header: "Total Income (PKR)", key: "totalIncome", width: 18 },
  { header: "Income %", key: "incomePercentage", width: 12 },
  { header: "Payment Destination", key: "paymentDestination", width: 22 },
  { header: "Payment Schedule", key: "paymentSchedule", width: 18 },
  { header: "Payment Mode", key: "paymentMode", width: 16 },
  { header: "Payment Receive Date", key: "paymentReceiveDate", width: 18 },
  { header: "Transaction Reference", key: "transactionReference", width: 22 },
  { header: "Payment Remarks", key: "paymentRemarks", width: 26 },
  { header: "Lost Reason", key: "lostReason", width: 24 },
  { header: "Notes", key: "notes", width: 30 },
  { header: "Created At", key: "createdAt", width: 14 },
];

function num(v: string | number | null | undefined): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function isoDate(v: string | null | undefined): string {
  if (!v) return "—";
  return String(v).slice(0, 10);
}

function formatDealMonth(v: string | null | undefined): string {
  if (!v) return "—";
  const iso = String(v).slice(0, 10);
  const m = iso.match(/^(\d{4})-(\d{2})/);
  if (!m) return "—";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, 1);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", { month: "long", year: "numeric" });
}

export function mapDealToFullExportRow(
  d: FullDealExportInput,
): Record<string, string | number | null | undefined> {
  return {
    dealNumber: d.dealNumber,
    dealMonth: formatDealMonth(d.paymentReceiveDate || d.wonDate || d.dealDate || d.createdAt),
    dealType: d.dealType === "renewal" ? "Renewal" : "Fresh",
    policyMode: d.policyMode === "takaful" ? "Takaful" : "Conventional",
    policyType: d.policyType === "bulk" ? "Bulk Policy" : "Single Policy",
    policyNumber: d.policyNumber || "—",
    coverNoteNumber: d.coverNoteNumber || "—",
    clientName: d.clientName || "—",
    insuranceTypeName: d.insuranceTypeName || "—",
    companyName: d.companyName || "—",
    stageName: d.stageName || "—",
    sourceName: d.sourceName || "—",
    doName: d.doName || "—",
    teamName: d.teamName || "—",
    city: d.city || "—",
    dealDate: isoDate(d.dealDate),
    wonDate: isoDate(d.wonDate),
    policyStartDate: isoDate(d.policyStartDate),
    policyEndDate: isoDate(d.policyEndDate),
    renewalDate: isoDate(d.renewalDate),
    grossPremium: num(d.grossPremium),
    netPremium: num(d.netPremium),
    underwrittenPremium: num(d.underwrittenPremium),
    loading: num(d.loading),
    basePercentage: num(d.basePercentage),
    taggedPremiumPercentage: num(d.taggedPremiumPercentage),
    taggedPremium: num(d.taggedPremium),
    commissionPercentage: num(d.commissionPercentage),
    commissionBeforeTax: num(d.commissionBeforeTax),
    commissionTax: num(d.commissionTax),
    commissionAfterTax: num(d.commissionAfterTax),
    marketingBudgetPercentage: num(d.marketingBudgetPercentage),
    marketingBeforeTax: num(d.marketingBeforeTax),
    marketingTax: num(d.marketingTax),
    marketingAfterTax: num(d.marketingAfterTax),
    b2bCommissionType: d.b2bCommissionType || "—",
    b2bCommission: num(d.b2bCommission),
    b2bTakerName: d.b2bTakerName || "—",
    totalIncome: num(d.totalIncome),
    incomePercentage: num(d.incomePercentage),
    paymentDestination:
      d.paymentDestination === "insurance_company"
        ? "Paid to Insurance Company"
        : d.paymentDestination === "company"
          ? "Paid to Company"
          : d.paymentDestination || "—",
    paymentSchedule: d.paymentSchedule || "—",
    paymentMode: d.paymentMode || "—",
    paymentReceiveDate: isoDate(d.paymentReceiveDate),
    transactionReference: d.transactionReference || "—",
    paymentRemarks: d.paymentRemarks || "—",
    lostReason: d.lostReason || "—",
    notes: d.notes || "—",
    createdAt: isoDate(d.createdAt),
  };
}
