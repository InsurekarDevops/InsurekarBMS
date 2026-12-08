import { describe, expect, it } from "vitest";
import {
  applyAdvanceDeduction,
  computePayrollNetSalary,
  needsTravelCommissionApproval,
} from "./payroll-and-travel.service";

describe("payroll-and-travel.service", () => {
  it("computes net salary accurately with Decimal.js", () => {
    const net = computePayrollNetSalary({
      grossSalary: "100000",
      allowances: "15000",
      bonuses: "5000",
      commissionAmount: "12500.50",
      reimbursementAmount: "2500",
      taxAmount: "5000",
      deductions: "1500.25",
      advanceDeduction: "10000",
    });
    expect(net).toBe("118500.25");
  });

  it("floors net salary at 0.00 when deductions exceed earnings", () => {
    const net = computePayrollNetSalary({
      grossSalary: "20000",
      deductions: "30000",
    });
    expect(net).toBe("0.00");
  });

  it("decrements salary advance balance and marks settled at 0", () => {
    const partial = applyAdvanceDeduction("50000", "15000");
    expect(partial).toEqual({
      newBalance: "35000.00",
      deducted: "15000.00",
      status: "active",
    });

    const settled = applyAdvanceDeduction("10000", "15000");
    expect(settled).toEqual({
      newBalance: "0.00",
      deducted: "10000.00",
      status: "settled",
    });
  });

  it("flags travel commission approval strictly above 45%", () => {
    expect(needsTravelCommissionApproval("45")).toBe(false);
    expect(needsTravelCommissionApproval("45.00")).toBe(false);
    expect(needsTravelCommissionApproval("45.01")).toBe(true);
    expect(needsTravelCommissionApproval("50")).toBe(true);
  });
});
