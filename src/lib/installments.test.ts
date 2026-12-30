import { describe, expect, it } from "vitest";
import {
  installmentCollected,
  installmentDue,
  installmentOutstanding,
  installmentPaymentState,
  isPlanFullyPaid,
  latestPaidDate,
  planCollectedRatio,
  planCollectedTotal,
  planOutstandingTotal,
  resolveInstallmentPaidPeriod,
  resolvePaidAmount,
  mergeInstallmentEvidence,
  latestCollectionEvidence,
} from "./installments";

describe("installment payment helpers", () => {
  it("uses amount, then net, then gross as the amount due", () => {
    expect(installmentDue({ amount: "24500.00", grossPremium: "0" }).toFixed(2)).toBe("24500.00");
    expect(
      installmentDue({ amount: "0", grossPremium: "820000.00", netPremium: "750000.00" }).toFixed(2),
    ).toBe("750000.00");
    expect(installmentDue({ grossPremium: "820000.00" }).toFixed(2)).toBe("820000.00");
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

  it("stores the full amount when a row is flagged paid without an amount", () => {
    // Exactly what the Paid dropdown used to submit (paidAmount 0): storing 0
    // made the next read derive "due" and left the money out of Accounts.
    expect(
      resolvePaidAmount({ amount: "45000.00", paidAmount: "0", paymentStatus: "paid" }).toFixed(2),
    ).toBe("45000.00");
    expect(
      resolvePaidAmount({ amount: "45000.00", paidAmount: "", paymentStatus: "paid" }).toFixed(2),
    ).toBe("45000.00");
  });

  it("keeps explicit paid amounts and leaves unpaid rows at zero", () => {
    expect(
      resolvePaidAmount({ amount: "100000", paidAmount: "40000", paymentStatus: "partial" }).toFixed(
        2,
      ),
    ).toBe("40000.00");
    expect(resolvePaidAmount({ amount: "100000", paidAmount: "0", paymentStatus: "due" }).toFixed(2)).toBe(
      "0.00",
    );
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

  it("computes collected ratio from due (amount first) with partial rows counted", () => {
    expect(planCollectedRatio([]).toFixed(4)).toBe("1.0000");
    expect(planCollectedRatio(quarterly).toFixed(4)).toBe("0.3750");
    expect(
      planCollectedRatio([
        { amount: "25000.00", grossPremium: "40000.00", paidAmount: "30000.00" },
        { amount: "25000.00", paidAmount: "0" },
      ]).toFixed(4),
    ).toBe("0.5000");
  });

  it("uses the latest paid date as the collection date", () => {
    expect(latestPaidDate(annual)).toBe("2026-12-15");
    expect(latestPaidDate(quarterly)).toBe("2026-08-31");
    expect(latestPaidDate([])).toBeNull();
  });
});

describe("instalment paid date and tagged period", () => {
  it("derives tagged month/year from the edited paid date", () => {
    expect(
      resolveInstallmentPaidPeriod({
        paidDate: "2026-06-30",
        isPaid: true,
        installmentNumber: 2,
      }),
    ).toEqual({ paidDate: "2026-06-30", taggedMonth: 6, taggedYear: 2026 });
  });

  it("rejects a paid row without a paid date instead of stamping today", () => {
    expect(() =>
      resolveInstallmentPaidPeriod({
        paidDate: null,
        isPaid: true,
        installmentNumber: 3,
      }),
    ).toThrow("Instalment 3 is marked Paid but has no Paid Date");
  });

  it("rejects an invalid paid date", () => {
    expect(() =>
      resolveInstallmentPaidPeriod({
        paidDate: "2026-02-30",
        isPaid: true,
        installmentNumber: 1,
      }),
    ).toThrow("Instalment 1 has an invalid Paid Date");
  });

  it("does not tag unpaid or partially paid rows", () => {
    expect(
      resolveInstallmentPaidPeriod({
        paidDate: "2026-06-30",
        isPaid: false,
        installmentNumber: 1,
      }),
    ).toEqual({ paidDate: "2026-06-30", taggedMonth: null, taggedYear: null });
    expect(
      resolveInstallmentPaidPeriod({ paidDate: null, isPaid: false, installmentNumber: 1 }),
    ).toEqual({ paidDate: null, taggedMonth: null, taggedYear: null });
  });
});

describe("per-instalment collection evidence", () => {
  it("keeps the stored value when the row does not carry the field", () => {
    expect(mergeInstallmentEvidence(undefined, "Bank Transfer")).toBe("Bank Transfer");
    expect(mergeInstallmentEvidence(undefined, null)).toBeNull();
  });

  it("clears the field when the user empties it", () => {
    expect(mergeInstallmentEvidence("", "Bank Transfer")).toBeNull();
    expect(mergeInstallmentEvidence("   ", "TID-1")).toBeNull();
  });

  it("stores the submitted text, trimmed", () => {
    expect(mergeInstallmentEvidence(" Cheque ", "Bank Transfer")).toBe("Cheque");
  });
});

describe("latest collection evidence", () => {
  it("uses the highest instalment that recorded a method or reference", () => {
    expect(
      latestCollectionEvidence([
        { installmentNumber: 2, paymentMode: "Cheque", transactionReference: "CHQ-2" },
        { installmentNumber: 1, paymentMode: null, transactionReference: null },
        { installmentNumber: 3, paymentMode: null, transactionReference: null },
      ]),
    ).toEqual({ paymentMode: "Cheque", transactionReference: "CHQ-2" });
  });

  it("falls back to nothing when no row recorded evidence", () => {
    expect(latestCollectionEvidence([{ installmentNumber: 1 }])).toEqual({
      paymentMode: null,
      transactionReference: null,
    });
  });
});
