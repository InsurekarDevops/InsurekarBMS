import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { fmtPKR } from "@/lib/format";

export interface FinalSettlementPdfInput {
  employeeName: string;
  employeeCode?: string | null;
  department?: string | null;
  resignationDate?: string | null;
  lastWorkingDay: string;
  settlementMonthLabel: string;
  settlementYear: number;
  status: string;
  pendingSalary: number;
  leaveEncashment: number;
  pfPayable: number;
  otherDues: number;
  loanRecovery: number;
  advanceRecovery: number;
  assetRecovery: number;
  otherDeductions: number;
  netSettlement: number;
  notes?: string | null;
}

export function downloadFinalSettlementPdf(data: FinalSettlementPdfInput) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("Insurekar — Employee Final Settlement", 14, 18);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100);
  doc.text(
    `Settlement Period: ${data.settlementMonthLabel} ${data.settlementYear}   |   Status: ${data.status.toUpperCase()}`,
    14,
    25,
  );
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 30,
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 2.5 },
    body: [
      ["Employee Name", data.employeeName, "Employee Code", data.employeeCode || "—"],
      ["Department", data.department || "—", "Resignation Date", data.resignationDate || "—"],
      ["Last Working Day", data.lastWorkingDay, "Settlement Status", data.status.toUpperCase()],
    ],
  });

  const totalPayable =
    data.pendingSalary + data.leaveEncashment + data.pfPayable + data.otherDues;
  const totalRecovery =
    data.loanRecovery + data.advanceRecovery + data.assetRecovery + data.otherDeductions;

  const afterInfoY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 65;

  autoTable(doc, {
    startY: afterInfoY + 6,
    theme: "striped",
    head: [["Payable to Employee", "Amount (PKR)", "Recoverable by Company", "Amount (PKR)"]],
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9, cellPadding: 2.5 },
    columnStyles: {
      1: { halign: "right" },
      3: { halign: "right" },
    },
    body: [
      ["Pending Salary", fmtPKR(data.pendingSalary), "Loan Recovery", fmtPKR(data.loanRecovery)],
      [
        "Leave Encashment",
        fmtPKR(data.leaveEncashment),
        "Advance Recovery",
        fmtPKR(data.advanceRecovery),
      ],
      [
        "Provident Fund (PF)",
        fmtPKR(data.pfPayable),
        "Asset Buyback / Recovery",
        fmtPKR(data.assetRecovery),
      ],
      ["Other Dues", fmtPKR(data.otherDues), "Other Deductions", fmtPKR(data.otherDeductions)],
      [
        { content: "Total Payable", styles: { fontStyle: "bold" } },
        { content: fmtPKR(totalPayable), styles: { fontStyle: "bold" } },
        { content: "Total Recoverable", styles: { fontStyle: "bold" } },
        { content: fmtPKR(totalRecovery), styles: { fontStyle: "bold" } },
      ],
    ],
  });

  const afterTableY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 135;

  const settlementDirection =
    data.netSettlement >= 0 ? "Net Payable to Employee" : "Net Recoverable from Employee";

  doc.setFillColor(241, 245, 249);
  doc.rect(14, afterTableY + 6, 182, 12, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`${settlementDirection}: ${fmtPKR(Math.abs(data.netSettlement))}`, 18, afterTableY + 14);

  if (data.notes) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Notes: ${data.notes}`, 14, afterTableY + 25);
  }

  doc.setFontSize(8);
  doc.setTextColor(120);
  doc.text("System-generated final settlement statement from Insurekar BMS.", 14, 285);

  const safeName = data.employeeName.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  doc.save(
    `final-settlement-${safeName}-${data.settlementYear}-${data.settlementMonthLabel.toLowerCase()}.pdf`,
  );
}
