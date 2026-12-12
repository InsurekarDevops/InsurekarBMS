import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { dealDocuments, deals } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { clientKey, hit } from "@/lib/rate-limit";
import { fetchWithTimeout } from "@/lib/safe-action";
import {
  getObjectBufferFromR2,
  isValidR2Key,
  sanitizeFileName,
} from "@/lib/services/r2-storage.service";
import {
  assertFolderAccess,
  isLegacyStorageUrl,
  parseAttachmentKey,
  parseRefundStorageKey,
} from "@/lib/services/attachment-access";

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
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function resolveMimeType(fileName: string): string {
  const match = fileName
    .trim()
    .toLowerCase()
    .match(/\.[a-z0-9]+$/);
  // Never trust a content type supplied by an upstream (legacy) host: the file
  // extension decides, and anything unknown is served as a generic download.
  return (match ? MIME_BY_EXT[match[0]] : undefined) ?? "application/octet-stream";
}

function isSafeClientError(message: string): boolean {
  return (
    message.startsWith("Unauthorized") ||
    message.startsWith("Forbidden") ||
    message.startsWith("Not found") ||
    message.startsWith("Validation:")
  );
}

async function fetchStoredFile(key: string): Promise<{ buffer: Buffer }> {
  if (isLegacyStorageUrl(key)) {
    const res = await fetchWithTimeout(key, {}, 10_000);
    if (!res.ok) {
      throw new Error(`Not found: Upstream document returned ${res.status}.`);
    }
    const arrayBuffer = await res.arrayBuffer();
    return { buffer: Buffer.from(arrayBuffer) };
  }
  if (!isValidR2Key(key) && !parseRefundStorageKey(key)) {
    throw new Error("Validation: Invalid storage key.");
  }
  const buffer = await getObjectBufferFromR2(key);
  return { buffer };
}

function buildFileResponse(params: { buffer: Buffer; fileName: string; download: boolean }) {
  const safeName = sanitizeFileName(params.fileName);
  const contentType = resolveMimeType(safeName);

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
    const limit = hit(`download:${clientKey(req)}`, 150, 60_000);
    if (!limit.ok) {
      return NextResponse.json(
        { error: `Too many download requests. Try again in ${limit.retryAfter}s.` },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
      );
    }

    const scope = await getServerVisibilityScope();
    const { searchParams } = new URL(req.url);

    const dealDocumentId = searchParams.get("dealDocumentId")?.trim();
    const rawKey = searchParams.get("key")?.trim();
    const nameParam = searchParams.get("name")?.trim();
    const download = searchParams.get("download") === "1";

    if (dealDocumentId) {
      if (!UuidSchema.safeParse(dealDocumentId).success) {
        return NextResponse.json({ error: "Validation: Invalid document ID." }, { status: 400 });
      }

      const doc = await db.query.dealDocuments.findFirst({
        where: and(eq(dealDocuments.id, dealDocumentId), isNull(dealDocuments.deletedAt)),
      });

      if (!doc) {
        return NextResponse.json({ error: "Not found: Document not found." }, { status: 404 });
      }

      const deal = await db.query.deals.findFirst({
        where: and(eq(deals.id, doc.dealId), buildDealScopeWhere(scope)),
        columns: { id: true },
      });

      if (!deal) {
        return NextResponse.json({ error: "Forbidden: Access denied." }, { status: 403 });
      }

      const key = doc.r2Key || doc.storagePath;
      if (!key) {
        return NextResponse.json(
          { error: "Not found: Missing document storage key." },
          { status: 404 },
        );
      }

      const { buffer } = await fetchStoredFile(key);
      return buildFileResponse({
        buffer,
        fileName: doc.fileName,
        download,
      });
    }

    if (rawKey) {
      // Only the configured legacy Supabase origin may be fetched by URL; every
      // other key must be a real R2 key whose owning record is in scope.
      if (!isLegacyStorageUrl(rawKey)) {
        const parsed = parseAttachmentKey(rawKey) ?? parseRefundStorageKey(rawKey);
        if (!parsed) {
          return NextResponse.json({ error: "Validation: Invalid storage key." }, { status: 400 });
        }
        await assertFolderAccess(scope, parsed.folder, parsed.entityId);
      }

      const fileName = nameParam
        ? sanitizeFileName(nameParam)
        : sanitizeFileName(rawKey.split("/").pop() ?? "document");

      const { buffer } = await fetchStoredFile(rawKey);
      return buildFileResponse({
        buffer,
        fileName,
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
