"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif"]);
const FRAME_EXTS = new Set(["pdf", "txt", "csv"]);

function detectKind(fileName: string): "image" | "frame" | "other" {
  const ext = fileName.trim().toLowerCase().split(".").pop() ?? "";
  if (IMAGE_EXTS.has(ext)) return "image";
  if (FRAME_EXTS.has(ext)) return "frame";
  return "other";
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

  useEffect(() => {
    setZoom(100);
    setRotation(0);
  }, [previewUrl]);

  const kind = useMemo(() => detectKind(fileName), [fileName]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[95vw] h-[88vh] flex flex-col gap-0 p-0 overflow-hidden">
        <DialogHeader className="px-5 py-3.5 pr-12 border-b border-border flex-row items-center justify-between gap-3 space-y-0">
          <div className="min-w-0 flex items-center gap-2.5">
            <DialogTitle className="text-sm sm:text-base font-semibold truncate">
              {fileName}
            </DialogTitle>
            {docType && (
              <Badge variant="secondary" className="shrink-0 text-[11px]">
                {docType}
              </Badge>
            )}
            <DialogDescription className="sr-only">
              In-platform document preview
            </DialogDescription>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {kind === "image" && (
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
              {/* eslint-disable-next-line @next/next/no-img-element */}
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
          ) : kind === "frame" ? (
            <iframe
              src={previewUrl}
              title={fileName}
              className="w-full h-full border-0 bg-white"
            />
          ) : (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                <FileText className="w-6 h-6 text-muted-foreground" />
              </div>
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-medium">
                  Inline preview is not available for this file format.
                </p>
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
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
