"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportToBrandedPdf } from "@/lib/export-utils";

export interface HierarchyExportRow {
  level: string;
  employee: string;
  designation: string;
  reportsTo: string;
  station: string;
}

export function HierarchyPdfButton({ rows }: { rows: HierarchyExportRow[] }) {
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => {
        void exportToBrandedPdf({
          filename: "Insurekar-Organisation-Hierarchy.pdf",
          title: "Insurekar Organisation Structure — Hierarchy Chart",
          subtitle: "Direct reporting lines from the employee roster",
          orientation: "landscape",
          columns: [
            { header: "Level", key: "level" },
            { header: "Employee", key: "employee" },
            { header: "Designation", key: "designation" },
            { header: "Reports To", key: "reportsTo" },
            { header: "Branch / Station", key: "station" },
          ],
          rows: rows as unknown as Record<string, string | number | null | undefined>[],
        });
      }}
    >
      <Download className="h-3.5 w-3.5 mr-1.5" />
      Download Hierarchy PDF
    </Button>
  );
}
