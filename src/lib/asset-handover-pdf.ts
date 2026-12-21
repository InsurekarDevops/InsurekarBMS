import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export interface AssetHandoverPdfInput {
  mode: "handover" | "return";
  employeeName: string;
  employeeCode?: string | null;
  department?: string | null;
  designation?: string | null;
  cnicNumber?: string | null;
  phone?: string | null;
  assetName: string;
  assetCategory?: string | null;
  assetCode?: string | null;
  serialNumber?: string | null;
  imeiNumber?: string | null;
  chassisNumber?: string | null;
  registrationNumber?: string | null;
  condition?: string | null;
  accessories?: string | null;
  notes?: string | null;
  dateIso?: string | null;
}

export function downloadAssetHandoverPdf(data: AssetHandoverPdfInput) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const isReturn = data.mode === "return";
  const formTitle = isReturn ? "ASSET RETURN & CLEARANCE FORM" : "ASSET HANDOVER FORM";
  const dateStr = data.dateIso || new Date().toISOString().slice(0, 10);

  // Branded Navy Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 28, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("INSUREKAR", 14, 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text("Broker Management System · HR & Operations", 14, 20);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(formTitle, 196, 14, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(`Date: ${dateStr}`, 196, 20, { align: "right" });

  doc.setTextColor(15, 23, 42);

  // Section 1: Employee Details
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("1. Employee Information", 14, 38);

  autoTable(doc, {
    startY: 41,
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 2.8, lineColor: [203, 213, 225] },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 34 },
      1: { cellWidth: 57 },
      2: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 34 },
      3: { cellWidth: 57 },
    },
    body: [
      ["Employee Name", data.employeeName || "—", "Employee Code", data.employeeCode || "—"],
      ["Department", data.department || "—", "Designation", data.designation || "—"],
      ["CNIC Number", data.cnicNumber || "—", "Phone Number", data.phone || "—"],
    ],
  });

  const afterEmpY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 76;

  // Section 2: Asset Details
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("2. Asset Information", 14, afterEmpY + 10);

  autoTable(doc, {
    startY: afterEmpY + 13,
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 2.8, lineColor: [203, 213, 225] },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 34 },
      1: { cellWidth: 57 },
      2: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 34 },
      3: { cellWidth: 57 },
    },
    body: [
      ["Asset Name", data.assetName || "—", "Category", data.assetCategory || "—"],
      ["Asset Code", data.assetCode || "—", "Serial Number", data.serialNumber || "—"],
      ["IMEI Number", data.imeiNumber || "—", "Reg. / Chassis No.", [data.registrationNumber, data.chassisNumber].filter(Boolean).join(" / ") || "—"],
      ["Condition", data.condition || (isReturn ? "Verified at Return" : "Good / Working"), "Accessories", data.accessories || "Charger / Keys / Standard"],
    ],
  });

  const afterAssetY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 125;

  // Section 3: Remarks / Condition Notes
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("3. Condition & Remarks", 14, afterAssetY + 10);

  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, afterAssetY + 13, 182, 20, 2, 2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    data.notes ||
      (isReturn
        ? "Asset inspected upon return. Any missing accessories or damage noted above."
        : "Asset handed over in working condition with listed accessories."),
    17,
    afterAssetY + 20,
    { maxWidth: 176 },
  );

  // Section 4: Declaration / Terms
  const termsY = afterAssetY + 42;
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("4. Acknowledgement & Declaration", 14, termsY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  const declaration = isReturn
    ? "I confirm that the above-mentioned company asset has been returned to Insurekar Operations / IT in the condition noted above. Upon verification and sign-off below, this asset is cleared for HR & Final Settlement records."
    : "I acknowledge receipt of the above-mentioned company asset in good working order. I agree to use it responsibly for official duties, report any loss or damage immediately, and return it to Insurekar upon request or prior to separation / final settlement. Any unreturned or negligently damaged asset may be recovered under company policy.";
  doc.text(declaration, 14, termsY + 6, { maxWidth: 182, lineHeightFactor: 1.45 });

  // Section 5: Signature Blocks (generous space for wet signatures)
  const sigTopY = Math.max(termsY + 34, 218);
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);

  const boxes = [
    { x: 14, title: "Employee Signature" },
    { x: 76, title: isReturn ? "Received By (Admin / IT)" : "Issued By (Admin / IT)" },
    { x: 138, title: "HR / Management Approval" },
  ];

  for (const box of boxes) {
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(box.x, sigTopY, 58, 42, 2, 2);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(box.title, box.x + 3, sigTopY + 6);

    // Signature line
    doc.setDrawColor(148, 163, 184);
    doc.line(box.x + 4, sigTopY + 28, box.x + 54, sigTopY + 28);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text("Signature", box.x + 4, sigTopY + 32);
    doc.text("Date: ____ / ____ / 20____", box.x + 4, sigTopY + 38);
    doc.setTextColor(15, 23, 42);
  }

  // Footer
  doc.setFontSize(8);
  doc.setTextColor(120);
  doc.text(
    "Insurekar BMS · Attach the signed copy to the Employee Profile under HRMS → Employees.",
    105,
    286,
    { align: "center" },
  );

  const safeName = (data.employeeName || "employee").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  const safeAsset = (data.assetCode || data.assetName || "asset")
    .replace(/[^a-z0-9]+/gi, "-")
    .toLowerCase();
  doc.save(`insurekar-asset-${data.mode}-${safeName}-${safeAsset}.pdf`);
}
