import { describe, expect, it } from "vitest";
import { collectPaymentReceiptUploads, hasPaymentReceiptUpload } from "./deal-receipts";

const fakeFile = (name: string) => ({ name }) as unknown as File;

describe("deal payment receipts", () => {
  it("counts top-level payment receipts", () => {
    const result = hasPaymentReceiptUpload({ receiptFiles: [fakeFile("main.pdf")] });
    expect(result).toBe(true);
  });

  it("counts a receipt attached to a quarterly installment row", () => {
    const installments = [
      { label: "1st Quarter", receiptFile: fakeFile("q1.pdf") },
      { label: "2nd Quarter", receiptFile: fakeFile("q2.pdf") },
      { label: "3rd Quarter", receiptFile: fakeFile("q3.pdf") },
      { label: "4th Quarter", receiptFile: fakeFile("q4.pdf") },
    ];

    expect(hasPaymentReceiptUpload({ receiptFiles: [], installments })).toBe(true);
    const uploads = collectPaymentReceiptUploads({ receiptFiles: [], installments });
    expect(uploads).toHaveLength(4);
    expect(uploads.map((u) => u.installmentNumber)).toEqual([1, 2, 3, 4]);
    expect(uploads[0]?.docType).toBe("1st Quarter Receipt");
  });

  it("reports no receipt when neither top-level nor row receipts exist", () => {
    const installments = [
      { label: "1st Quarter", receiptFile: null },
      { label: "2nd Quarter" },
    ];
    expect(hasPaymentReceiptUpload({ receiptFiles: [], installments })).toBe(false);
    expect(collectPaymentReceiptUploads({ receiptFiles: [], installments })).toEqual([]);
  });

  it("keeps top-level receipts ahead of installment receipts and numbers rows from one", () => {
    const installments = [
      { label: "1st Quarter", receiptFile: null },
      { label: "2nd Quarter", receiptFile: fakeFile("q2.pdf") },
    ];
    const uploads = collectPaymentReceiptUploads({
      receiptFiles: [fakeFile("main.pdf")],
      installments,
    });
    expect(uploads).toHaveLength(2);
    expect(uploads[0]).toMatchObject({ docType: "Payment Receipt" });
    expect(uploads[0]?.installmentNumber).toBeUndefined();
    expect(uploads[1]).toMatchObject({
      docType: "2nd Quarter Receipt",
      installmentNumber: 2,
    });
  });
});
