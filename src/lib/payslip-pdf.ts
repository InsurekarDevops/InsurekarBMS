import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { fmtPKR } from "@/lib/format";

export interface PayslipPdfInput {
  employeeName: string;
  employeeCode?: string | null;
  department?: string | null;
  bankName?: string | null;
  bankAccountTitle?: string | null;
  bankAccountNumber?: string | null;
  bankIban?: string | null;
  monthLabel: string;
  year: number;
  status: string;
  baseSalary: number;
  otAllowance: number;
  fuelAllowance: number;
  foodAccommodationAllowance: number;
  arrearsAllowance: number;
  otherAllowances: number;
  grossPay: number;
  eobiDeduction: number;
  loanDeduction: number;
  taxDeduction: number;
  absentDeduction: number;
  pfDeduction: number;
  assetBuybackDeduction: number;
  advanceSalaryDeduction: number;
  otherDeductions: number;
  netPay: number;
  workingDays: number;
  absentDays: number;
  notes?: string | null;
}

export function downloadPayslipPdf(slip: PayslipPdfInput) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("Insurekar — Monthly Salary Slip", 14, 18);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100);
  doc.text(`Pay Period: ${slip.monthLabel} ${slip.year}   |   Status: ${slip.status.toUpperCase()}`, 14, 25);
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 30,
    theme: "grid",
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9, cellPadding: 2.5 },
    body: [
      ["Employee Name", slip.employeeName, "Employee Code", slip.employeeCode || "—"],
      ["Department", slip.department || "—", "Working / Absent Days", `${slip.workingDays} / ${slip.absentDays}`],
      ["Bank Name", slip.bankName || "—", "Account Title", slip.bankAccountTitle || "—"],
      ["Account Number", slip.bankAccountNumber || "—", "IBAN", slip.bankIban || "—"],
    ],
  });

  const totalDeductions =
    slip.eobiDeduction +
    slip.loanDeduction +
    slip.taxDeduction +
    slip.absentDeduction +
    slip.pfDeduction +
    slip.assetBuybackDeduction +
    slip.advanceSalaryDeduction +
    slip.otherDeductions;

  const afterInfoY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 72;

  autoTable(doc, {
    startY: afterInfoY + 6,
    theme: "striped",
    head: [["Earnings / Allowances", "Amount (PKR)", "Deductions", "Amount (PKR)"]],
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9, cellPadding: 2.5 },
    columnStyles: {
      1: { halign: "right" },
      3: { halign: "right" },
    },
    body: [
      ["Base Salary", fmtPKR(slip.baseSalary), "EOBI", fmtPKR(slip.eobiDeduction)],
      ["Overtime (OT)", fmtPKR(slip.otAllowance), "Loan Deduction", fmtPKR(slip.loanDeduction)],
      ["Fuel Allowance", fmtPKR(slip.fuelAllowance), "Income Tax", fmtPKR(slip.taxDeduction)],
      [
        "Food / Accommodation",
        fmtPKR(slip.foodAccommodationAllowance),
        "Absence Deduction",
        fmtPKR(slip.absentDeduction),
      ],
      ["Arrears", fmtPKR(slip.arrearsAllowance), "Provident Fund (PF)", fmtPKR(slip.pfDeduction)],
      [
        "Other Allowances",
        fmtPKR(slip.otherAllowances),
        "Asset Buyback",
        fmtPKR(slip.assetBuybackDeduction),
      ],
      ["", "", "Advance Salary", fmtPKR(slip.advanceSalaryDeduction)],
      ["", "", "Other Deductions", fmtPKR(slip.otherDeductions)],
      [
        { content: "Gross Pay", styles: { fontStyle: "bold" } },
        { content: fmtPKR(slip.grossPay), styles: { fontStyle: "bold" } },
        { content: "Total Deductions", styles: { fontStyle: "bold" } },
        { content: fmtPKR(totalDeductions), styles: { fontStyle: "bold" } },
      ],
    ],
  });

  const afterTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 155;

  doc.setFillColor(241, 245, 249);
  doc.rect(14, afterTableY + 6, 182, 12, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`Net Payable Salary: ${fmtPKR(slip.netPay)}`, 18, afterTableY + 14);

  if (slip.notes) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Notes: ${slip.notes}`, 14, afterTableY + 25);
  }

  doc.setFontSize(8);
  doc.setTextColor(120);
  doc.text("System-generated payslip from Insurekar BMS.", 14, 285);

  const safeName = slip.employeeName.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  doc.save(`payslip-${safeName}-${slip.year}-${slip.monthLabel.toLowerCase()}.pdf`);
}
