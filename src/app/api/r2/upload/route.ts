import { NextResponse } from "next/server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import {
  dealDocuments,
  deals,
  employeeExpenses,
  profiles,
  tickets,
  underwritingRequests,
} from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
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
    const scope = await getServerVisibilityScope();
    const formData = await req.formData();

    const file = formData.get("file");
    const folderRaw = String(formData.get("folder") ?? "general").trim();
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
    } else if (folderRaw === "underwriting") {
      if (!UuidSchema.safeParse(entityIdRaw).success) {
        return NextResponse.json(
          { error: "Validation: Valid underwriting request ID is required." },
          { status: 400 },
        );
      }
      const uw = await db.query.underwritingRequests.findFirst({
        where: and(
          eq(underwritingRequests.id, entityIdRaw),
          isNull(underwritingRequests.deletedAt),
        ),
        columns: { id: true },
      });
      if (!uw) {
        return NextResponse.json(
          { error: "Not found: Underwriting request not found." },
          { status: 404 },
        );
      }
    } else if (folderRaw === "tickets") {
      if (!UuidSchema.safeParse(entityIdRaw).success) {
        return NextResponse.json(
          { error: "Validation: Valid ticket ID is required." },
          { status: 400 },
        );
      }
      const ticket = await db.query.tickets.findFirst({
        where: and(eq(tickets.id, entityIdRaw), isNull(tickets.deletedAt)),
        columns: { id: true },
      });
      if (!ticket) {
        return NextResponse.json({ error: "Not found: Ticket not found." }, { status: 404 });
      }
    } else if (folderRaw === "expenses") {
      if (!UuidSchema.safeParse(entityIdRaw).success) {
        return NextResponse.json(
          { error: "Validation: Valid expense ID is required." },
          { status: 400 },
        );
      }
      const expense = await db.query.employeeExpenses.findFirst({
        where: eq(employeeExpenses.id, entityIdRaw),
        columns: { id: true, profileId: true },
      });
      if (!expense) {
        return NextResponse.json({ error: "Not found: Expense not found." }, { status: 404 });
      }
      if (!scope.all && expense.profileId !== scope.profileId) {
        let allowed = false;
        if (scope.role === "team_lead") {
          const owner = await db.query.profiles.findFirst({
            where: eq(profiles.id, expense.profileId),
            columns: { teamId: true },
          });
          allowed = !!owner?.teamId && scope.ledTeamIds.includes(owner.teamId);
        }
        if (!allowed) {
          return NextResponse.json({ error: "Forbidden: Access denied." }, { status: 403 });
        }
      }
    } else if (!UuidSchema.safeParse(entityIdRaw).success && !entityIdRaw) {
      return NextResponse.json({ error: "Validation: Entity ID is required." }, { status: 400 });
    }

    const key = buildR2ObjectKey(folderRaw, entityIdRaw, safeFileName);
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
