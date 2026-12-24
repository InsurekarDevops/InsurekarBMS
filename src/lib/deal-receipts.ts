export interface PaymentReceiptInstallmentSource {
  label?: string;
  receiptFile?: File | null;
}

export interface PaymentReceiptUpload {
  file: File;
  docType: string;
  /** 1-based schedule row this receipt belongs to; absent for top-level receipts. */
  installmentNumber?: number;
}

/**
 * Single source of truth for which receipt files a new deal will upload, and
 * therefore which files satisfy the Won-stage receipt requirement.
 *
 * Attaching receipts to individual schedule rows is the normal flow for
 * Monthly / Quarterly / Bi-Annually periods, so those rows count just like the
 * top-level Payment Receipts input.
 */
export function collectPaymentReceiptUploads(input: {
  receiptFiles: readonly File[];
  installments?: readonly PaymentReceiptInstallmentSource[];
}): PaymentReceiptUpload[] {
  const uploads: PaymentReceiptUpload[] = input.receiptFiles.map((file) => ({
    file,
    docType: "Payment Receipt",
  }));

  (input.installments ?? []).forEach((row, index) => {
    if (!row.receiptFile) return;
    uploads.push({
      file: row.receiptFile,
      docType: `${row.label || `Instalment ${index + 1}`} Receipt`,
      installmentNumber: index + 1,
    });
  });

  return uploads;
}

export function hasPaymentReceiptUpload(input: {
  receiptFiles: readonly File[];
  installments?: readonly PaymentReceiptInstallmentSource[];
}): boolean {
  return collectPaymentReceiptUploads(input).length > 0;
}
