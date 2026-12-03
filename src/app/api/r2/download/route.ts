import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { dealDocuments, deals } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import {
  getPresignedDownloadUrl,
  isValidR2Key,
  sanitizeFileName,
} from "@/lib/services/r2-storage.service";

const UuidSchema = z.string().uuid();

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
          { error: "Not found: Missing object storage key." },
          { status: 404 },
        );
      }

      if (key.startsWith("http://") || key.startsWith("https://")) {
        return NextResponse.redirect(key);
      }

      const signedUrl = await getPresignedDownloadUrl({
        key,
        fileName: doc.fileName,
        inline: !download,
      });

      return NextResponse.redirect(signedUrl);
    }

    if (rawKey) {
      if (rawKey.startsWith("http://") || rawKey.startsWith("https://")) {
        return NextResponse.redirect(rawKey);
      }

      if (!isValidR2Key(rawKey)) {
        return NextResponse.json(
          { error: "Validation: Invalid storage key." },
          { status: 400 },
        );
      }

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

      const fileName = nameParam
        ? sanitizeFileName(nameParam)
        : sanitizeFileName(rawKey.split("/").pop() ?? "document");

      const signedUrl = await getPresignedDownloadUrl({
        key: rawKey,
        fileName,
        inline: !download,
      });

      return NextResponse.redirect(signedUrl);
    }

    return NextResponse.json(
      { error: "Validation: Specify dealDocumentId or key." },
      { status: 400 },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate download URL.";
    const status = message.startsWith("Unauthorized")
      ? 401
      : message.startsWith("Forbidden")
        ? 403
        : 500;
    console.error("[R2 Download Error]", err);
    return NextResponse.json({ error: message }, { status });
  }
}
