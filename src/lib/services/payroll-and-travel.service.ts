import Decimal from "decimal.js";

export function computePayrollNetSalary(input: {
  grossSalary: string | number;
  allowances?: string | number;
  bonuses?: string | number;
  commissionAmount?: string | number;
  reimbursementAmount?: string | number;
  taxAmount?: string | number;
  deductions?: string | number;
  advanceDeduction?: string | number;
}): string {
  const gross = new Decimal(input.grossSalary || 0);
  const allowances = new Decimal(input.allowances || 0);
  const bonuses = new Decimal(input.bonuses || 0);
  const commission = new Decimal(input.commissionAmount || 0);
  const reimbursement = new Decimal(input.reimbursementAmount || 0);
  const tax = new Decimal(input.taxAmount || 0);
  const deductions = new Decimal(input.deductions || 0);
  const advance = new Decimal(input.advanceDeduction || 0);

  const net = gross
    .plus(allowances)
    .plus(bonuses)
    .plus(commission)
    .plus(reimbursement)
    .minus(tax)
    .minus(deductions)
    .minus(advance);

  return Decimal.max(net, 0).toFixed(2);
}

export function applyAdvanceDeduction(
  remainingBalance: string | number,
  deductionAmount: string | number,
): { newBalance: string; deducted: string; status: "active" | "settled" } {
  const rem = new Decimal(remainingBalance || 0);
  const ded = Decimal.min(rem, new Decimal(deductionAmount || 0));
  const next = Decimal.max(rem.minus(ded), 0);
  return {
    newBalance: next.toFixed(2),
    deducted: ded.toFixed(2),
    status: next.isZero() ? "settled" : "active",
  };
}

export function needsTravelCommissionApproval(
  commissionPercentage: string | number,
): boolean {
  return new Decimal(commissionPercentage || 0).gt(45);
}
