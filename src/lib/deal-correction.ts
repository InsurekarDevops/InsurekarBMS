import { dealRecordFields } from "@/lib/deal-record-fields";

/**
 * Deal correction controls.
 *
 * The correction surface is driven by the live-schema catalog in
 * `deal-record-fields.ts` (the same catalog the original schema dump produced)
 * so a field can only be corrected if the database actually has it. Two groups
 * are excluded on purpose:
 *
 *  - system-owned columns — the deal number, the trigger-written posting
 *    status, the legacy base premium audit copy, and the generated B2B tax
 *    amounts. Writing them raises errors or silently rewrites an audit trail.
 *  - fields the normal "Edit Deal" form already owns (premium, commission,
 *    dates, ownership, notes). Duplicating them here would give the same value
 *    two different validations.
 *
 * What remains is the settlement / B2B / underwriting metadata that nothing
 * else in the app can currently fix once a deal is saved.
 */

export type DealCorrectionType = "text" | "number" | "date" | "select" | "reference";

export type DealCorrectionReference = "companies" | "profiles" | "stages" | "types" | "sources" | "teams";

export interface DealCorrectionField {
  key: string;
  label: string;
  type: DealCorrectionType;
  options?: Array<{ value: string; label: string }>;
  reference?: DealCorrectionReference;
  /** Percentage/numeric precision accepted from the form. */
  decimals?: number;
  /** Allowed in the dialog but never required. */
  nullable?: boolean;
}

export const DEAL_CORRECTION_SYSTEM_OWNED = [
  "deal_number",
  "base_premium",
  "posting_status",
  "b2b_tax_amount",
  "b2b_net_amount",
] as const;

export const DEAL_CORRECTION_HANDLED_BY_EDIT_FORM = [
  "client_id",
  "cover_note_number",
  "policy_number",
  "source_id",
  "insurance_company_id",
  "insurance_type_id",
  "stage_id",
  "assigned_do_id",
  "team_id",
  "team_lead_id",
  "gross_premium",
  "net_premium",
  "base_percentage",
  "commission_percentage",
  "marketing_budget_percentage",
  "loading",
  "b2b_commission",
  "policy_start_date",
  "policy_end_date",
  "notes",
  "deal_type",
] as const;

const FIELD_META: Record<string, Omit<DealCorrectionField, "key">> = {
  payment_schedule: {
    label: "Payment Schedule",
    type: "select",
    nullable: true,
    options: [
      { value: "Annually", label: "Annually" },
      { value: "Bi-Annually", label: "Bi-Annually" },
      { value: "Quarterly", label: "Quarterly" },
      { value: "Monthly", label: "Monthly" },
      { value: "Custom", label: "Custom" },
    ],
  },
  payment_mode: { label: "Payment Mode", type: "text", nullable: true },
  payment_receive_date: { label: "Payment Received On", type: "date", nullable: true },
  received_by: { label: "Received By", type: "reference", reference: "profiles", nullable: true },
  payment_destination: {
    label: "Payment Destination",
    type: "select",
    options: [
      { value: "company", label: "Company" },
      { value: "insurance_company", label: "Insurance Company" },
    ],
  },
  payment_proof_url: { label: "Payment Proof URL", type: "text", nullable: true },
  payment_year: { label: "Payment Year", type: "number", decimals: 0, nullable: true },
  payment_remarks: { label: "Payment Remarks", type: "text", nullable: true },
  underwritten_premium: { label: "Underwritten Premium", type: "number", decimals: 2, nullable: true },
  policy_type: {
    label: "Policy Type",
    type: "select",
    options: [
      { value: "single", label: "Single" },
      { value: "bulk", label: "Bulk" },
      { value: "travel", label: "Travel" },
    ],
  },
  insurance_company_id_payment: {
    label: "Payment Insurance Company",
    type: "reference",
    reference: "companies",
    nullable: true,
  },
  b2b_taker_id: { label: "B2B Taker", type: "reference", reference: "profiles", nullable: true },
  b2b_taker_name: { label: "B2B Taker Name", type: "text", nullable: true },
  b2b_commission_type: {
    label: "B2B Commission Type",
    type: "select",
    options: [
      { value: "fixed", label: "Fixed" },
      { value: "percentage", label: "Percentage" },
    ],
  },
  b2b_commission_percentage: {
    label: "B2B Commission %",
    type: "number",
    decimals: 4,
    nullable: true,
  },
  b2b_tax_deduct: {
    label: "Deduct B2B Tax",
    type: "select",
    options: [
      { value: "true", label: "Yes" },
      { value: "false", label: "No" },
    ],
  },
  b2b_tax_rate: { label: "B2B Tax Rate %", type: "number", decimals: 4, nullable: true },
  b2b_transfer_status: {
    label: "B2B Transfer Status",
    type: "select",
    options: [
      { value: "pending", label: "Pending" },
      { value: "transferred", label: "Transferred" },
    ],
  },
  b2b_transfer_date: { label: "B2B Transfer Date", type: "date", nullable: true },
};

const catalogKeys = new Set((dealRecordFields["deals"] ?? []).map((field) => field.key));
const blocked = new Set<string>([
  ...DEAL_CORRECTION_SYSTEM_OWNED,
  ...DEAL_CORRECTION_HANDLED_BY_EDIT_FORM,
]);

/** Correction fields: catalogued, described here, and never system-owned. */
export const dealCorrectionFields: DealCorrectionField[] = Object.entries(FIELD_META)
  .filter(([key]) => catalogKeys.has(key) && !blocked.has(key))
  .map(([key, meta]) => ({ key, ...meta }));

const correctableKeys = new Set(dealCorrectionFields.map((field) => field.key));

export function isCorrectableDealField(key: string): boolean {
  return correctableKeys.has(key);
}

/** Field metadata for rendering/validating one correction input. */
export function getDealCorrectionField(key: string): DealCorrectionField | undefined {
  return dealCorrectionFields.find((field) => field.key === key);
}

/**
 * Reads the current values of the correction surface off a deal row so the
 * dialog opens pre-filled with what is actually stored.
 */
export function readDealCorrectionValues(
  record: Record<string, unknown>,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of dealCorrectionFields) {
    const raw = record[field.key];
    if (raw === null || raw === undefined) {
      values[field.key] = "";
      continue;
    }
    if (field.type === "date" && raw instanceof Date) {
      values[field.key] = raw.toISOString().slice(0, 10);
      continue;
    }
    values[field.key] = String(raw);
  }
  return values;
}
