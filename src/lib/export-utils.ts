"use client";

// Browser build of ExcelJS. The package default (`dist/es5/index.js`) pulls in
// `archiver` → Node's `fs`/`glob`, which Turbopack refuses to bundle for the
// client and which took every page rendering `TableExportButton` down with a
// 500. The pre-bundled browser artifact has no Node built-ins.
import ExcelJS from "exceljs/dist/exceljs.min.js";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
}

export async function exportToStyledExcel({
  filename,
  sheetName = "Report",
  columns,
  rows,
}: {
  filename: string;
  sheetName?: string;
  columns: ExportColumn[];
  rows: Record<string, string | number | null | undefined>[];
}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);

  ws.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width ?? Math.max(c.header.length + 4, 16),
  }));

  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F294A" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "left" };
  headerRow.height = 24;

  for (const r of rows) {
    ws.addRow(r);
  }

  ws.views = [{ state: "frozen", ySplit: 1 }];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([new Uint8Array(buffer as ArrayBuffer)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

interface LoadedLogo {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Loads the high-res Insurekar logo and converts it via Canvas into a PNG
 * data URL with natural pixel dimensions so jsPDF renders it crisply at its
 * true aspect ratio in all browsers (including when the source asset is WebP).
 */
async function loadLogoDataUrl(): Promise<LoadedLogo | null> {
  const candidates = ["/insurekar-logo.webp", "/favicon.png"];
  for (const src of candidates) {
    try {
      const loaded = await new Promise<LoadedLogo | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try {
            const w = img.naturalWidth || 200;
            const h = img.naturalHeight || 100;
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            resolve({ dataUrl: canvas.toDataURL("image/png"), width: w, height: h });
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = src;
      });
      if (loaded) return loaded;
    } catch {
      // Try next fallback candidate
    }
  }
  return null;
}

export async function exportToBrandedPdf({
  filename,
  title,
  subtitle,
  summaryPairs,
  columns,
  rows,
  orientation = "landscape",
}: {
  filename: string;
  title: string;
  subtitle?: string;
  summaryPairs?: { label: string; value: string }[];
  columns?: ExportColumn[];
  rows?: Record<string, string | number | null | undefined>[];
  orientation?: "portrait" | "landscape";
}) {
  const doc = new jsPDF({ orientation, unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Light background header band with Insurekar logo
  doc.setFillColor(248, 250, 252);
  doc.rect(0, 0, pageWidth, 28, "F");
  doc.setDrawColor(226, 232, 240);
  doc.line(0, 28, pageWidth, 28);

  const logo = await loadLogoDataUrl();
  let textStartX = margin;
  if (logo) {
    const maxLogoH = 12;
    const maxLogoW = 34;
    const ratio = logo.width / Math.max(1, logo.height);
    let drawW = maxLogoH * ratio;
    let drawH = maxLogoH;
    if (drawW > maxLogoW) {
      drawW = maxLogoW;
      drawH = drawW / ratio;
    }
    const drawY = (28 - drawH) / 2;
    doc.addImage(logo.dataUrl, "PNG", margin, drawY, drawW, drawH);
    textStartX = margin + drawW + 5;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Insurekar BMS", textStartX, 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(title, textStartX, 19);

  if (subtitle) {
    doc.setFontSize(8.5);
    doc.text(subtitle, pageWidth - margin, 19, { align: "right" });
  }

  let cursorY = 35;

  if (summaryPairs && summaryPairs.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      theme: "grid",
      styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42] },
      columnStyles: {
        0: { fontStyle: "bold", fillColor: [248, 250, 252], cellWidth: 45 },
      },
      body: summaryPairs.map((p) => [p.label, p.value]),
    });
    cursorY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY
      ? (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6
      : cursorY + 20;
  }

  if (columns && rows && columns.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: margin, right: margin },
      head: [columns.map((c) => c.header)],
      body: rows.map((r) => columns.map((c) => String(r[c.key] ?? "—"))),
      styles: { fontSize: 8, cellPadding: 2.2, textColor: [15, 23, 42] },
      headStyles: {
        fillColor: [15, 41, 74],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didDrawPage: (data) => {
        const pageCount = doc.getNumberOfPages();
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `Page ${data.pageNumber} of ${pageCount} · Generated ${new Date().toLocaleDateString()}`,
          pageWidth - margin,
          doc.internal.pageSize.getHeight() - 8,
          { align: "right" },
        );
      },
    });
  }

  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}
