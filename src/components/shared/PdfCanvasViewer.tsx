"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PdfCanvasViewerProps {
  url: string;
  fileName: string;
  zoom: number;
  rotation: number;
  onError: (msg: string) => void;
}

const INITIAL_PAGE_LIMIT = 25;

export function PdfCanvasViewer({
  url,
  fileName,
  zoom,
  rotation,
  onError,
}: PdfCanvasViewerProps) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [visiblePages, setVisiblePages] = useState(INITIAL_PAGE_LIMIT);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let loadingTask: PDFDocumentLoadingTask | null = null;
    let cancelled = false;

    setLoading(true);
    setPdfDoc(null);
    setNumPages(0);
    setVisiblePages(INITIAL_PAGE_LIMIT);

    (async () => {
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          credentials: "same-origin",
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(payload.error || `Failed to load PDF (${res.status}).`);
        }

        const bytes = new Uint8Array(await res.arrayBuffer());
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        loadingTask = pdfjs.getDocument({ data: bytes });
        const doc = await loadingTask.promise;

        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        setPdfDoc(doc);
        setNumPages(doc.numPages);
      } catch (err: unknown) {
        if (
          cancelled ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        onError(
          err instanceof Error ? err.message : "Unable to render PDF inline.",
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [url, onError]);

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin" />
        <p className="text-sm">Rendering {fileName}...</p>
      </div>
    );
  }

  if (!pdfDoc || numPages === 0) {
    return null;
  }

  const pageCountToRender = Math.min(numPages, visiblePages);

  return (
    <div className="min-h-full w-full flex flex-col items-center p-6 space-y-4">
      <div className="text-xs text-muted-foreground bg-background border rounded-full px-3 py-1 shadow-xs">
        {numPages} {numPages === 1 ? "page" : "pages"}
      </div>

      {Array.from({ length: pageCountToRender }, (_, idx) => (
        <PdfPageCanvas
          key={idx + 1}
          pdfDoc={pdfDoc}
          pageNumber={idx + 1}
          zoom={zoom}
          rotation={rotation}
        />
      ))}

      {numPages > visiblePages && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setVisiblePages(numPages)}
        >
          Show all {numPages} pages
        </Button>
      )}
    </div>
  );
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  zoom,
  rotation,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  rotation: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const scale = (zoom / 100) * 1.25;
        const viewport = page.getViewport({ scale, rotation });
        const renderViewport = page.getViewport({
          scale: scale * dpr,
          rotation,
        });

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport: renderViewport,
        });
        await renderTask.promise;
      } catch (err: unknown) {
        if (
          err instanceof Error &&
          err.name === "RenderingCancelledException"
        ) {
          return;
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask) {
        renderTask.cancel();
      }
    };
  }, [pdfDoc, pageNumber, zoom, rotation]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={`Page ${pageNumber}`}
      className="bg-white rounded shadow-sm border border-border/60 max-w-full"
    />
  );
}
