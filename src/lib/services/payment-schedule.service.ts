import "server-only";
import Decimal from "decimal.js";

export type PaymentScheduleType =
  | "Monthly"
  | "Quarterly"
  | "Bi-Annually"
  | "Annually"
  | "Custom"
  | "Annual"
  | "Half-Yearly";

export function normalizeScheduleType(
  raw: string | null | undefined,
): "Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom" {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "monthly") return "Monthly";
  if (v === "quarterly") return "Quarterly";
  if (v === "bi-annually" || v === "half-yearly" || v === "bi-annual") {
    return "Bi-Annually";
  }
  if (v === "custom") return "Custom";
  return "Annually";
}

export interface InstallmentPlan {
  label: string;
  dueDate: string; // YYYY-MM-DD
  amount: string; // Decimal string
}

export interface PaymentScheduleInput {
  scheduleType: PaymentScheduleType;
  policyStartDate: string; // YYYY-MM-DD
  totalAmount: string; // Decimal string
  customInstallments?: Array<{ dueDate: string; amount: string }>;
}

const SCHEDULE_COUNT: Record<
  "Monthly" | "Quarterly" | "Bi-Annually" | "Annually" | "Custom",
  number
> = {
  Monthly: 12,
  Quarterly: 4,
  "Bi-Annually": 2,
  Annually: 1,
  Custom: 0,
};

const SCHEDULE_LABELS: Record<number, string[]> = {
  12: Array.from({ length: 12 }, (_, i) => `Month ${i + 1}`),
  4: ["1st Quarter", "2nd Quarter", "3rd Quarter", "4th Quarter"],
  2: ["1st Half", "2nd Half"],
  1: ["Full Payment"],
};

/**
 * Generates installment plan with even distribution and remainder allocation.
 * Last installment receives any rounding remainder to ensure sum equals total.
 * 
 * Best Practice: Largest Remainder Method ensures exact sum match.
 */
export function generatePaymentSchedule(
  input: PaymentScheduleInput
): InstallmentPlan[] {
  const normalized = normalizeScheduleType(input.scheduleType);
  if (normalized === "Custom") {
    return (input.customInstallments ?? []).map((ins, i) => ({
      label: `Installment ${i + 1}`,
      dueDate: ins.dueDate,
      amount: ins.amount,
    }));
  }

  const count = SCHEDULE_COUNT[normalized];
  const labels = SCHEDULE_LABELS[count] ?? [`Installment 1`];
  const startDate = new Date(input.policyStartDate + "T00:00:00");
  const monthStep = 12 / count;

  const total = new Decimal(input.totalAmount);
  const perInstallment = total.div(count).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const allocated = perInstallment.times(count - 1);
  const finalAmount = total.minus(allocated); // Remainder goes to last installment

  const plan: InstallmentPlan[] = [];

  for (let i = 0; i < count; i++) {
    const dueDate = new Date(startDate);
    dueDate.setMonth(dueDate.getMonth() + Math.round(i * monthStep));

    const yyyy = dueDate.getFullYear();
    const mm = String(dueDate.getMonth() + 1).padStart(2, "0");
    const dd = String(dueDate.getDate()).padStart(2, "0");

    plan.push({
      label: labels[i] ?? `Installment ${i + 1}`,
      dueDate: `${yyyy}-${mm}-${dd}`,
      amount: (i === count - 1 ? finalAmount : perInstallment).toFixed(2),
    });
  }

  return plan;
}

/**
 * Validates that custom installments sum exactly to expected total.
 * Allows 1 paisa (0.01) tolerance for floating-point rounding.
 */
export function validateCustomInstallmentSum(
  installments: Array<{ amount: string }>,
  expectedTotal: string
): { valid: boolean; difference: string } {
  const sum = installments.reduce(
    (acc, ins) => acc.plus(new Decimal(ins.amount || 0)),
    new Decimal(0)
  );
  const expected = new Decimal(expectedTotal);
  const diff = sum.minus(expected);

  return {
    valid: diff.abs().lessThan(0.01), // Allow 1 paisa tolerance
    difference: diff.toFixed(2),
  };
}

/**
 * Splits the deal's Net Premium across the instalments pro-rata to each
 * instalment's gross amount.
 *
 * Collection is gross-based: `amount` is the premium that falls due (it equals
 * `gross_premium`). The net premium is still stored per instalment because the
 * Won/net rollups read it, so it is distributed here instead of being copied
 * from the payment amount. The rounding remainder lands on the last row, so the
 * instalments always add up to the deal's net premium exactly.
 */
export function allocateNetPremium(amounts: string[], netPremium: string): string[] {
  if (amounts.length === 0) return [];

  const net = new Decimal(netPremium || 0);
  const grossTotal = amounts.reduce(
    (sum, amount) => sum.plus(new Decimal(amount || 0)),
    new Decimal(0),
  );
  if (!net.greaterThan(0) || !grossTotal.greaterThan(0)) {
    return amounts.map(() => "0.00");
  }

  let allocated = new Decimal(0);
  return amounts.map((amount, index) => {
    if (index === amounts.length - 1) return net.minus(allocated).toFixed(2);
    const share = net
      .times(new Decimal(amount || 0))
      .div(grossTotal)
      .toDecimalPlaces(2, Decimal.ROUND_DOWN);
    allocated = allocated.plus(share);
    return share.toFixed(2);
  });
}

/**
 * Splits an amount into equal periods, keeping the rounding remainder on the
 * last one (the underwritten premium is split evenly across a Quarterly /
 * Bi-Annually plan).
 */
export function splitEvenly(total: string | number, periods: number): string[] {
  if (periods <= 0) return [];
  const amount = new Decimal(total || 0);
  const per = amount.div(periods).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const shares = Array.from({ length: periods }, () => per);
  shares[periods - 1] = shares[periods - 1].plus(amount.minus(per.times(periods)));
  return shares.map((share) => share.toFixed(2));
}

/**
 * A saved plan must add up to the deal's Gross Premium — that is the premium
 * being collected and the figure receivables/invoices are raised against.
 * 1 paisa tolerance covers rounding on generated schedules.
 */
export function validatePlanTotal(
  amounts: string[],
  grossPremium: string,
): { valid: boolean; total: string; difference: string } {
  const total = amounts.reduce(
    (sum, amount) => sum.plus(new Decimal(amount || 0)),
    new Decimal(0),
  );
  const difference = total.minus(new Decimal(grossPremium || 0));

  return {
    valid: difference.abs().lessThanOrEqualTo(0.01),
    total: total.toFixed(2),
    difference: difference.toFixed(2),
  };
}

/**
 * Validates travel bulk policy transfer matching.
 * Transfer total must match payable total (whole rupee comparison).
 */
export function validateTravelTransferMatch(
  policies: Array<{ premium: string; commissionPercentage: string }>,
  transfers: Array<{ amount: string }>
): { valid: boolean; difference: number } {
  let totalPayable = new Decimal(0);

  policies.forEach((p) => {
    const premium = new Decimal(p.premium || 0);
    const commPct = new Decimal(p.commissionPercentage || 0);
    const commission = premium.times(commPct).div(100);
    const payable = premium.minus(commission);
    totalPayable = totalPayable.plus(payable);
  });

  const totalTransferred = transfers.reduce(
    (sum, t) => sum.plus(new Decimal(t.amount || 0)),
    new Decimal(0)
  );

  const diff = totalTransferred.minus(totalPayable);
  const roundedDiff = Math.round(diff.toNumber());

  return {
    valid: roundedDiff === 0,
    difference: roundedDiff,
  };
}


/** Derives tagged month (1-12) and year from a YYYY-MM-DD paidDate string. */
export function deriveTaggedPeriod(
  paidDate: string | null | undefined,
): { taggedMonth: number | null; taggedYear: number | null } {
  if (!paidDate || !/^\d{4}-\d{2}-\d{2}$/.test(paidDate.trim())) {
    return { taggedMonth: null, taggedYear: null };
  }
  const [y, m] = paidDate.trim().split("-").map(Number);
  return { taggedMonth: m, taggedYear: y };
}
