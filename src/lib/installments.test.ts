import { describe, expect, it } from "vitest";
import {
  installmentCollected,
  installmentDue,
  installmentOutstanding,
  installmentPaymentState,
} from "./installments";

describe("installment payment helpers", () => {
  it("uses amount, then gross, then net as the amount due", () => {
    expect(installmentDue({ amount: "24500.00", grossPremium: "0" }).toFixed(2)).toBe("24500.00");
    expect(installmentDue({ amount: "0", grossPremium: "820000.00" }).toFixed(2)).toBe("820000.00");
    expect(installmentDue({ netPremium: "750000.00" }).toFixed(2)).toBe("750000.00");
  });

  it("counts a partial payment as collected", () => {
    const row = { amount: "100000.00", paidAmount: "40000.00", paymentStatus: "due" };
    expect(installmentCollected(row).toFixed(2)).toBe("40000.00");
    expect(installmentOutstanding(row).toFixed(2)).toBe("60000.00");
    expect(installmentPaymentState(row)).toBe("partial");
  });

  it("never collects more than the amount due", () => {
    const row = { amount: "50000.00", paidAmount: "80000.00" };
    expect(installmentCollected(row).toFixed(2)).toBe("50000.00");
    expect(installmentOutstanding(row).toFixed(2)).toBe("0.00");
    expect(installmentPaymentState(row)).toBe("paid");
  });

  it("treats a legacy paid flag without an amount as fully collected", () => {
    const row = { amount: "30000.00", paidAmount: "0", paymentStatus: "paid" };
    expect(installmentCollected(row).toFixed(2)).toBe("30000.00");
    expect(installmentPaymentState(row)).toBe("paid");
  });

  it("reports unpaid rows as due with the full amount outstanding", () => {
    const row = { amount: "120000.00", paidAmount: "0", paymentStatus: "due" };
    expect(installmentCollected(row).toFixed(2)).toBe("0.00");
    expect(installmentOutstanding(row).toFixed(2)).toBe("120000.00");
    expect(installmentPaymentState(row)).toBe("due");
  });
});
