import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { dealDocuments, deals, refundDocuments } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { clientKey, hit } from "@/lib/rate-limit";
import { assertFolderAccess } from "@/lib/services/attachment-access";
import {
  MAX_UPLOAD_BYTES,
  buildR2ObjectKey,
  isAllowedContentType,
  isAllowedFolder,
  sanitizeFileName,
  uploadObjectToR2,
} from "@/lib/services/r2-storage.service";

const UuidSchema = z.string().uuid();

export async function POST(req: Request) {
  try {
    // Cheap check before the (expensive) multipart parse.
    const limit = hit(`upload:${clientKey(req)}`, 40, 60_000);
    if (!limit.ok) {
      return NextResponse.json(
        { error: `Too many uploads. Try again in ${limit.retryAfter}s.` },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
      );
    }

    const scope = await getServerVisibilityScope();
    const formData = await req.formData();

    const file = formData.get("file");
    const folderRaw = String(formData.get("folder") ?? "").trim();
    const entityIdRaw = String(formData.get("entityId") ?? "").trim();
    const docTypeRaw = String(formData.get("docType") ?? "Document").trim();

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Validation: A file is required." }, { status: 400 });
    }

    if (!isAllowedFolder(folderRaw)) {
      return NextResponse.json({ error: "Validation: Invalid upload folder." }, { status: 400 });
    }

    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Validation: File size must be between 1 byte and 4.5 MB." },
        { status: 400 },
      );
    }

    const safeFileName = sanitizeFileName(file.name);
    if (!isAllowedContentType(file.type, safeFileName)) {
      return NextResponse.json({ error: "Validation: Unsupported file type." }, { status: 400 });
    }

    const docType = docTypeRaw.slice(0, 80) || "Document";
    let dealClientId: string | null = null;

    if (folderRaw === "deals") {
      if (!UuidSchema.safeParse(entityIdRaw).success) {
        return NextResponse.json(
          { error: "Validation: Valid deal ID is required." },
          { status: 400 },
        );
      }
      const deal = await db.query.deals.findFirst({
        where: and(eq(deals.id, entityIdRaw), buildDealScopeWhere(scope)),
        columns: { id: true, clientId: true },
      });
      if (!deal) {
        return NextResponse.json(
          { error: "Forbidden: Deal not found or access denied." },
          { status: 403 },
        );
      }
      dealClientId = deal.clientId;
    } else {
      if (!UuidSchema.safeParse(entityIdRaw).success) {
        return NextResponse.json(
          { error: "Validation: Valid entity ID is required." },
          { status: 400 },
        );
      }
      // Single shared rule for tickets, underwriting, employees, expenses,
      // refunds and general files. Reads use the same helper, so a folder can
      // never be readable but write-protected (or the other way round).
      await assertFolderAccess(scope, folderRaw, entityIdRaw);
    }

    const key =
      folderRaw === "refunds"
        ? // Legacy-compatible layout required by the refund_documents path
          // constraint: <refundId>/<documentType>/<file>.
          `${entityIdRaw}/${docType === "policy" ? "policy" : "refusal_letter"}/${Date.now()}-${crypto
            .randomUUID()
            .slice(0, 8)}-${safeFileName}`
        : buildR2ObjectKey(folderRaw, entityIdRaw, safeFileName);
    const buffer = Buffer.from(await file.arrayBuffer());
    const { bucket } = await uploadObjectToR2({
      key,
      body: buffer,
      contentType: file.type || "application/octet-stream",
    });

    if (folderRaw === "deals") {
      const [inserted] = await db
        .insert(dealDocuments)
        .values({
          dealId: entityIdRaw,
          clientId: dealClientId,
          fileName: safeFileName,
          storagePath: key,
          docType,
          uploadedBy: scope.profileId,
          storageProvider: "r2",
          r2Bucket: bucket,
          r2Key: key,
        })
        .returning({
          id: dealDocuments.id,
          fileName: dealDocuments.fileName,
          docType: dealDocuments.docType,
          storagePath: dealDocuments.storagePath,
          createdAt: dealDocuments.createdAt,
        });

      return NextResponse.json({
        ok: true,
        bucket,
        key,
        document: {
          ...inserted,
          createdAt: inserted.createdAt.toISOString(),
        },
      });
    }

    if (folderRaw === "underwriting") {
      const result = await db.execute<{
        id: string;
        name: string;
        doc_type: string;
        file_path: string;
        created_at: string;
      }>(sql`
        INSERT INTO public.underwriting_documents (
          request_id, name, doc_type, file_path, status, uploaded_by
        )
        VALUES (
          ${entityIdRaw},
          ${safeFileName},
          ${docType},
          ${key},
          'received'::public.uw_req_status,
          ${scope.profileId}
        )
        RETURNING id, name, doc_type, file_path, created_at
      `);
      const row = result[0];
      return NextResponse.json({
        ok: true,
        bucket,
        key,
        document: row,
      });
    }

    if (folderRaw === "tickets") {
      const result = await db.execute<{
        id: string;
        attachment_url: string;
        message: string;
        created_at: string;
      }>(sql`
        INSERT INTO public.ticket_messages (
          ticket_id, message, attachment_url, created_by
        )
        VALUES (
          ${entityIdRaw},
          ${`Attached file: ${safeFileName}`},
          ${key},
          ${scope.profileId}
        )
        RETURNING id, attachment_url, message, created_at
      `);
      return NextResponse.json({
        ok: true,
        bucket,
        key,
        attachment: result[0],
      });
    }

    if (folderRaw === "refunds") {
      // Refund proofs are either a refusal letter or the policy copy. The
      // document type is part of the storage path, matching migration 0007.
      const refundDocType = docType === "policy" ? "policy" : "refusal_letter";
      const [inserted] = await db
        .insert(refundDocuments)
        .values({
          refundId: entityIdRaw,
          documentType: refundDocType,
          fileName: safeFileName,
          storagePath: key,
          uploadedBy: scope.profileId,
        })
        .returning({
          id: refundDocuments.id,
          documentType: refundDocuments.documentType,
          fileName: refundDocuments.fileName,
          storagePath: refundDocuments.storagePath,
        });

      return NextResponse.json({ ok: true, bucket, key, document: inserted });
    }

    return NextResponse.json({
      ok: true,
      bucket,
      key,
      fileName: safeFileName,
      docType,
    });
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
    const message = isSafe ? raw : "Failed to upload document.";
    console.error("[Document Upload Error]", err);
    return NextResponse.json({ error: message }, { status });
  }
}
