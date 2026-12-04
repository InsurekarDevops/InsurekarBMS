import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { dealDocuments, deals } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { fetchWithTimeout } from "@/lib/safe-action";
import { convertBufferToPreview } from "@/lib/services/document-preview.service";
import {
  getObjectBufferFromR2,
  isValidR2Key,
  sanitizeFileName,
} from "@/lib/services/r2-storage.service";

const UuidSchema = z.string().uuid();

async function loadBuffer(key: string): Promise<Buffer> {
  if (key.startsWith("http://") || key.startsWith("https://")) {
    const res = await fetchWithTimeout(key, {}, 10_000);
    if (!res.ok) {
      throw new Error(`Not found: Upstream document returned ${res.status}.`);
    }
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }
  return getObjectBufferFromR2(key);
}

export async function GET(req: Request) {
  try {
    const scope = await getServerVisibilityScope();
    const { searchParams } = new URL(req.url);

    const dealDocumentId = searchParams.get("dealDocumentId")?.trim();
    const rawKey = searchParams.get("key")?.trim();
    const nameParam = searchParams.get("name")?.trim();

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
          { error: "Not found: Missing object storage key." },
          { status: 404 },
        );
      }

      const buffer = await loadBuffer(key);
      const payload = await convertBufferToPreview(buffer, doc.fileName);
      return NextResponse.json(payload);
    }

    if (rawKey) {
      if (
        !rawKey.startsWith("http://") &&
        !rawKey.startsWith("https://") &&
        !isValidR2Key(rawKey)
      ) {
        return NextResponse.json(
          { error: "Validation: Invalid storage key." },
          { status: 400 },
        );
      }

      if (!rawKey.startsWith("http://") && !rawKey.startsWith("https://")) {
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

      const buffer = await loadBuffer(rawKey);
      const payload = await convertBufferToPreview(buffer, fileName);
      return NextResponse.json(payload);
    }

    return NextResponse.json(
      { error: "Validation: Specify dealDocumentId or key." },
      { status: 400 },
    );
  } catch (err) {
    const raw = err instanceof Error ? err.message : "";
    const isSafe =
      raw.startsWith("Unauthorized") ||
      raw.startsWith("Forbidden") ||
      raw.startsWith("Not found") ||
      raw.startsWith("Validation:");
    const status = raw.startsWith("Unauthorized")
      ? 401
      : raw.startsWith("Forbidden")
        ? 403
        : raw.startsWith("Not found")
          ? 404
          : raw.startsWith("Validation:")
            ? 400
            : 500;
    const message = isSafe ? raw : "Failed to preview document.";
    console.error("[Document Preview Error]", err);
    return NextResponse.json({ error: message }, { status });
  }
}
