import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { dealDocuments, deals } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { fetchWithTimeout } from "@/lib/safe-action";
import {
  getObjectBufferFromR2,
  isValidR2Key,
  sanitizeFileName,
} from "@/lib/services/r2-storage.service";

const UuidSchema = z.string().uuid();

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".doc": "application/msword",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx":
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function resolveMimeType(fileName: string, fallback?: string): string {
  const match = fileName.trim().toLowerCase().match(/\.[a-z0-9]+$/);
  return (match ? MIME_BY_EXT[match[0]] : undefined) || fallback || "application/octet-stream";
}

function isSafeClientError(message: string): boolean {
  return (
    message.startsWith("Unauthorized") ||
    message.startsWith("Forbidden") ||
    message.startsWith("Not found") ||
    message.startsWith("Validation:")
  );
}

async function fetchStoredFile(key: string): Promise<{
  buffer: Buffer;
  contentType: string | undefined;
}> {
  if (key.startsWith("http://") || key.startsWith("https://")) {
    const res = await fetchWithTimeout(key, {}, 10_000);
    if (!res.ok) {
      throw new Error(`Not found: Upstream document returned ${res.status}.`);
    }
    const arrayBuffer = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      contentType: res.headers.get("content-type") ?? undefined,
    };
  }
  const buffer = await getObjectBufferFromR2(key);
  return { buffer, contentType: undefined };
}

function buildFileResponse(params: {
  buffer: Buffer;
  fileName: string;
  upstreamContentType?: string;
  download: boolean;
}) {
  const safeName = sanitizeFileName(params.fileName);
  const contentType = resolveMimeType(safeName, params.upstreamContentType);

  return new NextResponse(new Uint8Array(params.buffer), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `${params.download ? "attachment" : "inline"}; filename="${safeName}"`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(req: Request) {
  try {
    const scope = await getServerVisibilityScope();
    const { searchParams } = new URL(req.url);

    const dealDocumentId = searchParams.get("dealDocumentId")?.trim();
    const rawKey = searchParams.get("key")?.trim();
    const nameParam = searchParams.get("name")?.trim();
    const download = searchParams.get("download") === "1";

    if (dealDocumentId) {
      if (!UuidSchema.safeParse(dealDocumentId).success) {
        return NextResponse.json(
          { error: "Validation: Invalid document ID." },
          { status: 400 },
        );
      }

      const doc = await db.query.dealDocuments.findFirst({
        where: and(
          eq(dealDocuments.id, dealDocumentId),
          isNull(dealDocuments.deletedAt),
        ),
      });

      if (!doc) {
        return NextResponse.json(
          { error: "Not found: Document not found." },
          { status: 404 },
        );
      }

      const deal = await db.query.deals.findFirst({
        where: and(eq(deals.id, doc.dealId), buildDealScopeWhere(scope)),
        columns: { id: true },
      });

      if (!deal) {
        return NextResponse.json(
          { error: "Forbidden: Access denied." },
          { status: 403 },
        );
      }

      const key = doc.r2Key || doc.storagePath;
      if (!key) {
        return NextResponse.json(
          { error: "Not found: Missing document storage key." },
          { status: 404 },
        );
      }

      const { buffer, contentType } = await fetchStoredFile(key);
      return buildFileResponse({
        buffer,
        fileName: doc.fileName,
        upstreamContentType: contentType,
        download,
      });
    }

    if (rawKey) {
      const isHttp =
        rawKey.startsWith("http://") || rawKey.startsWith("https://");

      if (!isHttp && !isValidR2Key(rawKey)) {
        return NextResponse.json(
          { error: "Validation: Invalid storage key." },
          { status: 400 },
        );
      }

      if (!isHttp) {
        const [folder, entityId] = rawKey.split("/");
        if (folder === "deals") {
          if (!UuidSchema.safeParse(entityId).success) {
            return NextResponse.json(
              { error: "Forbidden: Invalid deal storage key." },
              { status: 403 },
            );
          }
          const deal = await db.query.deals.findFirst({
            where: and(eq(deals.id, entityId), buildDealScopeWhere(scope)),
            columns: { id: true },
          });
          if (!deal) {
            return NextResponse.json(
              { error: "Forbidden: Access denied." },
              { status: 403 },
            );
          }
        }
      }

      const fileName = nameParam
        ? sanitizeFileName(nameParam)
        : sanitizeFileName(rawKey.split("/").pop() ?? "document");

      const { buffer, contentType } = await fetchStoredFile(rawKey);
      return buildFileResponse({
        buffer,
        fileName,
        upstreamContentType: contentType,
        download,
      });
    }

    return NextResponse.json(
      { error: "Validation: Specify dealDocumentId or key." },
      { status: 400 },
    );
  } catch (err) {
    const raw = err instanceof Error ? err.message : "";
    const status = raw.startsWith("Unauthorized")
      ? 401
      : raw.startsWith("Forbidden")
        ? 403
        : raw.startsWith("Not found")
          ? 404
          : raw.startsWith("Validation:")
            ? 400
            : 500;
    const message = isSafeClientError(raw) ? raw : "Failed to load document.";
    console.error("[Document File Error]", err);
    return NextResponse.json({ error: message }, { status });
  }
}
