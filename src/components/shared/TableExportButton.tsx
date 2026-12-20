"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayInKarachi } from "@/lib/notifications";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { exportToBrandedPdf, exportToStyledExcel, type ExportColumn } from "@/lib/export-utils";

interface TableExportButtonProps {
  title: string;
  filename: string;
  columns: ExportColumn[];
  rows: Record<string, string | number | null | undefined>[];
  dateKey?: string;
  /** Optional server-side audit hook awaited before a file is generated. */
  onExport?: () => void | Promise<void>;
}

export function TableExportButton({
  title,
  filename,
  columns,
  rows,
  dateKey,
  onExport,
}: TableExportButtonProps) {
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState<"all" | "month" | "range">("all");
  const [month, setMonth] = useState(() => todayInKarachi().slice(0, 7));
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [busy, setBusy] = useState(false);

  const getFilteredRows = () => {
    if (!dateKey || period === "all") return rows;
    return rows.filter((r) => {
      const raw = String(r[dateKey] ?? "");
      if (!raw) return false;
      const iso = raw.slice(0, 10);
      if (period === "month") return iso.startsWith(month);
      if (period === "range") {
        if (fromDate && iso < fromDate) return false;
        if (toDate && iso > toDate) return false;
      }
      return true;
    });
  };

  const handleExcel = async () => {
    setBusy(true);
    try {
      await onExport?.();
      await exportToStyledExcel({
        filename,
        sheetName: title.slice(0, 30),
        columns,
        rows: getFilteredRows(),
      });
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  const handlePdf = async () => {
    setBusy(true);
    try {
      await onExport?.();
      const filtered = getFilteredRows();
      await exportToBrandedPdf({
        filename,
        title,
        subtitle: `${filtered.length} records`,
        columns,
        rows: filtered,
      });
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Download className="mr-1.5 h-3.5 w-3.5" />
        Export
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Export {title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {dateKey && (
              <>
                <div className="space-y-1.5">
                  <Label>Period</Label>
                  <Select
                    value={period}
                    onValueChange={(v) => setPeriod(v as "all" | "month" | "range")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Dates</SelectItem>
                      <SelectItem value="month">Month Wise</SelectItem>
                      <SelectItem value="range">Date Range</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {period === "month" && (
                  <div className="space-y-1.5">
                    <Label>Month</Label>
                    <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
                  </div>
                )}

                {period === "range" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>From</Label>
                      <Input
                        type="date"
                        value={fromDate}
                        onChange={(e) => setFromDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>To</Label>
                      <Input
                        type="date"
                        value={toDate}
                        onChange={(e) => setToDate(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={handlePdf}>
              <FileText className="mr-1.5 h-4 w-4" />
              Download PDF
            </Button>
            <Button type="button" disabled={busy} onClick={handleExcel}>
              <FileSpreadsheet className="mr-1.5 h-4 w-4" />
              Prepare Excel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
