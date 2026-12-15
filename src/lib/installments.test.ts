import { describe, expect, it } from "vitest";
import {
  installmentCollected,
  installmentDue,
  installmentOutstanding,
  installmentPaymentState,
  isPlanFullyPaid,
  latestPaidDate,
  planCollectedTotal,
  planOutstandingTotal,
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

describe("plan-level totals", () => {
  const annual = [
    {
      amount: "2525032.00",
      paidAmount: "2525032.00",
      paymentStatus: "paid",
      paidDate: "2026-12-15",
    },
  ];
  const quarterly = [
    { amount: "100000.00", paidAmount: "100000.00", paymentStatus: "paid", paidDate: "2026-08-31" },
    { amount: "100000.00", paidAmount: "0", paymentStatus: "due", paidDate: null },
    { amount: "100000.00", paidAmount: "50000.00", paymentStatus: "partial", paidDate: null },
    { amount: "100000.00", paidAmount: "0", paymentStatus: "due", paidDate: null },
  ];

  it("treats a single fully paid annual period as a paid plan", () => {
    expect(isPlanFullyPaid(annual)).toBe(true);
    expect(planCollectedTotal(annual).toFixed(2)).toBe("2525032.00");
    expect(planOutstandingTotal(annual).toFixed(2)).toBe("0.00");
  });

  it("does not treat a partially collected quarterly plan as paid", () => {
    expect(isPlanFullyPaid(quarterly)).toBe(false);
    expect(planCollectedTotal(quarterly).toFixed(2)).toBe("150000.00");
    expect(planOutstandingTotal(quarterly).toFixed(2)).toBe("250000.00");
  });

  it("never calls an empty plan paid", () => {
    expect(isPlanFullyPaid([])).toBe(false);
  });

  it("uses the latest paid date as the collection date", () => {
    expect(latestPaidDate(annual)).toBe("2026-12-15");
    expect(latestPaidDate(quarterly)).toBe("2026-08-31");
    expect(latestPaidDate([])).toBeNull();
  });
});
