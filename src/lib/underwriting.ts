/**
 * Underwriting vocabulary shared by the list, create form, checklist and
 * detail page. The values mirror the database `uw_class` enum exactly
 * (`misc`, not `miscellaneous`; no `travel`/`property` members).
 */

export const UNDERWRITING_CLASSES = [
  { value: "motor", label: "Motor" },
  { value: "health", label: "Health" },
  { value: "life", label: "Life" },
  { value: "fire", label: "Fire" },
  { value: "marine", label: "Marine" },
  { value: "engineering", label: "Engineering" },
  { value: "liability", label: "Liability" },
  { value: "guarantee", label: "Guarantee" },
  { value: "misc", label: "Miscellaneous" },
  { value: "other", label: "Other" },
] as const;

export const UNDERWRITING_CLASS_LABELS: Record<string, string> = Object.fromEntries(
  UNDERWRITING_CLASSES.map((entry) => [entry.value, entry.label]),
);

/** Mirrors the database `uw_req_status` enum. */
export const REQUIREMENT_STATUSES = [
  { value: "pending", label: "Pending" },
  { value: "received", label: "Received" },
  { value: "not_applicable", label: "Not Applicable" },
  { value: "rejected", label: "Rejected" },
  { value: "expired", label: "Expired" },
] as const;

export const REQUIREMENT_STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  received: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  not_applicable: "bg-muted text-muted-foreground",
  rejected: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  expired: "bg-muted text-muted-foreground",
};

export const REQUIREMENT_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  REQUIREMENT_STATUSES.map((entry) => [entry.value, entry.label]),
);

/** Mirrors the workflow statuses accepted by `updateUnderwritingStatusAction`. */
export const UNDERWRITING_STATUSES = [
  { value: "quotation_requested", label: "Quotation Requested" },
  { value: "quotation_received", label: "Quotation Received" },
  { value: "information_required", label: "Info Required" },
  { value: "payment_pending", label: "Payment Pending" },
  { value: "completed", label: "Completed" },
  { value: "won", label: "Won" },
  { value: "policy_issued", label: "Policy Issued" },
] as const;

export const UNDERWRITING_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  UNDERWRITING_STATUSES.map((entry) => [entry.value, entry.label]),
);

/** Shared workflow badge tints (light + dark) used by list and detail screens. */
export const UNDERWRITING_STATUS_STYLES: Record<string, string> = {
  quotation_requested:
    "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  quotation_received:
    "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  information_required:
    "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400",
  payment_pending:
    "bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400",
  completed:
    "bg-teal-100 text-teal-700 dark:bg-teal-950/40 dark:text-teal-400",
  won: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  policy_issued:
    "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400",
};

export type UnderwritingStatus = (typeof UNDERWRITING_STATUSES)[number]["value"];
export type UnderwritingClass = (typeof UNDERWRITING_CLASSES)[number]["value"];
