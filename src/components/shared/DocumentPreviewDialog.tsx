"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Loader2,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PdfCanvasViewer } from "@/components/shared/PdfCanvasViewer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface DocumentPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fileName: string;
  docType?: string;
  previewUrl: string;
  downloadUrl: string;
}

interface SpreadsheetSheet {
  name: string;
  rows: string[][];
  totalRows: number;
  truncated: boolean;
}

type ServerPreviewPayload =
  | { kind: "html"; html: string; fileName: string }
  | { kind: "spreadsheet"; sheets: SpreadsheetSheet[]; fileName: string }
  | { kind: "text"; text: string; note?: string; fileName: string }
  | { kind: "unsupported"; message: string; fileName: string };

const IMAGE_EXTS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "bmp",
  "avif",
  "svg",
]);
const SERVER_EXTS = new Set([
  "docx",
  "doc",
  "xlsx",
  "xls",
  "ods",
  "csv",
  "txt",
  "md",
  "json",
  "xml",
  "log",
]);

function detectKind(fileName: string): "image" | "pdf" | "server" | "other" {
  const ext = fileName.trim().toLowerCase().split(".").pop() ?? "";
  if (IMAGE_EXTS.has(ext)) return "image";
  if (ext === "pdf") return "pdf";
  if (SERVER_EXTS.has(ext)) return "server";
  return "other";
}

function toPreviewApiUrl(previewUrl: string): string {
  if (previewUrl.includes("/api/documents/file")) {
    return previewUrl.replace("/api/documents/file", "/api/documents/preview");
  }
  return previewUrl.replace("/api/r2/download", "/api/documents/preview");
}

export function DocumentPreviewDialog({
  open,
  onOpenChange,
  fileName,
  docType,
  previewUrl,
  downloadUrl,
}: DocumentPreviewDialogProps) {
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverPreview, setServerPreview] =
    useState<ServerPreviewPayload | null>(null);
  const [activeSheet, setActiveSheet] = useState(0);

  const kind = useMemo(() => detectKind(fileName), [fileName]);

  useEffect(() => {
    setZoom(100);
    setRotation(0);
    setActiveSheet(0);
    setError(null);
  }, [previewUrl, open]);

  useEffect(() => {
    if (!open || kind !== "server" || !previewUrl) {
      setLoading(false);
      setError(null);
      setServerPreview(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setServerPreview(null);
    setActiveSheet(0);

    fetch(toPreviewApiUrl(previewUrl), { signal: controller.signal })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as
          | ServerPreviewPayload
          | { error?: string };
        if (!res.ok) {
          throw new Error(
            ("error" in data && data.error) || `Preview failed (${res.status})`,
          );
        }
        setServerPreview(data as ServerPreviewPayload);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load document preview.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [open, kind, previewUrl]);

  const currentSheet =
    serverPreview?.kind === "spreadsheet"
      ? serverPreview.sheets[activeSheet] ?? serverPreview.sheets[0]
      : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[95vw] h-[88vh] flex flex-col gap-0 p-0 overflow-hidden">
        <DialogHeader className="px-5 py-3.5 pr-12 border-b border-border flex-row items-center justify-between gap-3 space-y-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <DialogTitle className="text-sm sm:text-base font-semibold truncate">
              {fileName}
            </DialogTitle>
            {docType && (
              <Badge variant="secondary" className="shrink-0 text-xs">
                {docType}
              </Badge>
            )}
            <DialogDescription className="sr-only">
              In-platform document preview
            </DialogDescription>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(kind === "image" || kind === "pdf") && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setZoom((z) => Math.max(50, z - 25))}
                  disabled={zoom <= 50}
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </Button>
                <span className="text-xs text-muted-foreground w-10 text-center tabular-nums">
                  {zoom}%
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setZoom((z) => Math.min(250, z + 25))}
                  disabled={zoom >= 250}
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  aria-label="Rotate 90 degrees"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </Button>
              </>
            )}

            <Button type="button" variant="outline" size="sm" asChild>
              <a href={downloadUrl} download={fileName}>
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Download
              </a>
            </Button>
            <Button type="button" variant="outline" size="sm" asChild>
              <a href={previewUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                Open in new tab
              </a>
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 min-h-0 bg-muted/30 overflow-auto">
          {kind === "image" ? (
            <div className="min-h-full w-full flex items-center justify-center p-6">
              {/* Raw <img> on purpose: these are short-lived signed URLs from R2,
                  so next/image optimisation cannot fetch them. */}
              <img
                src={previewUrl}
                alt={fileName}
                style={{
                  width: `${zoom}%`,
                  maxWidth: zoom === 100 ? "100%" : "none",
                  transform: `rotate(${rotation}deg)`,
                }}
                className="object-contain rounded shadow-sm transition-transform duration-150"
              />
            </div>
          ) : kind === "pdf" ? (
            error ? (
              <FallbackView
                fileName={fileName}
                message={error}
                downloadUrl={downloadUrl}
                previewUrl={previewUrl}
              />
            ) : (
              <PdfCanvasViewer
                url={previewUrl}
                fileName={fileName}
                zoom={zoom}
                rotation={rotation}
                onError={setError}
              />
            )
          ) : kind === "server" ? (
            loading ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-muted-foreground">
                <Loader2 className="w-6 h-6 animate-spin" />
                <p className="text-sm">Loading document preview...</p>
              </div>
            ) : error ? (
              <FallbackView
                fileName={fileName}
                message={error}
                downloadUrl={downloadUrl}
                previewUrl={previewUrl}
              />
            ) : serverPreview?.kind === "html" ? (
              <iframe
                title={fileName}
                srcDoc={serverPreview.html}
                sandbox=""
                className="w-full h-full border-0 bg-card"
              />
            ) : serverPreview?.kind === "spreadsheet" ? (
              <div className="h-full flex flex-col bg-card">
                {serverPreview.sheets.length > 1 && (
                  <div className="flex items-center gap-1.5 px-4 py-2 border-b bg-muted/40 overflow-x-auto">
                    {serverPreview.sheets.map((s, idx) => (
                      <Button
                        key={s.name}
                        type="button"
                        size="sm"
                        variant={idx === activeSheet ? "default" : "outline"}
                        className="h-7 text-xs shrink-0"
                        onClick={() => setActiveSheet(idx)}
                      >
                        {s.name}
                      </Button>
                    ))}
                  </div>
                )}
                {currentSheet?.truncated && (
                  <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                    Showing first {currentSheet.rows.length} of{" "}
                    {currentSheet.totalRows} rows. Download the file for the
                    complete sheet.
                  </div>
                )}
                <div className="flex-1 overflow-auto">
                  {currentSheet && currentSheet.rows.length > 0 ? (
                    <table className="w-full border-collapse text-xs sm:text-sm">
                      <tbody>
                        {currentSheet.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={
                              rIdx === 0
                                ? "bg-muted/60 font-medium sticky top-0 z-10"
                                : "hover:bg-muted/20"
                            }
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="border border-border px-3 py-1.5 whitespace-nowrap tabular-nums"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="p-8 text-center text-sm text-muted-foreground">
                      This sheet is empty.
                    </div>
                  )}
                </div>
              </div>
            ) : serverPreview?.kind === "text" ? (
              <div className="p-6">
                {serverPreview.note && (
                  <p className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                    {serverPreview.note}
                  </p>
                )}
                <div className="rounded-lg border bg-card p-5 shadow-xs">
                  <pre className="text-xs sm:text-sm font-mono whitespace-pre-wrap break-words text-foreground">
                    {serverPreview.text}
                  </pre>
                </div>
              </div>
            ) : (
              <FallbackView
                fileName={fileName}
                message={
                  serverPreview?.kind === "unsupported"
                    ? serverPreview.message
                    : "Inline preview is not available for this file format."
                }
                downloadUrl={downloadUrl}
                previewUrl={previewUrl}
              />
            )
          ) : (
            <FallbackView
              fileName={fileName}
              message="Inline preview is not available for this file format."
              downloadUrl={downloadUrl}
              previewUrl={previewUrl}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FallbackView({
  fileName,
  message,
  downloadUrl,
  previewUrl,
}: {
  fileName: string;
  message: string;
  downloadUrl: string;
  previewUrl: string;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
      <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
        <FileText className="w-6 h-6 text-muted-foreground" />
      </div>
      <div className="space-y-1 max-w-md">
        <p className="text-sm font-medium">{message}</p>
        <p className="text-xs text-muted-foreground">
          Download the file or open it in a new browser tab to inspect{" "}
          <span className="font-medium text-foreground">{fileName}</span>.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" asChild>
          <a href={downloadUrl} download={fileName}>
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Download File
          </a>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <a href={previewUrl} target="_blank" rel="noreferrer">
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            Open in New Tab
          </a>
        </Button>
      </div>
    </div>
  );
}
