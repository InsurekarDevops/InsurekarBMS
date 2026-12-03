"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { buildDealScopeWhere } from "@/db/queries/deals.queries";
import { dealDocuments, deals } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import { sanitizeFileName } from "@/lib/services/r2-storage.service";

const UpdateDealDocumentSchema = z.object({
  documentId: z.string().uuid("Validation: Invalid document ID"),
  fileName: z.string().trim().min(1, "Validation: File name is required").max(160),
  docType: z.string().trim().min(1, "Validation: Document type is required").max(80),
});

const SoftDeleteDealDocumentSchema = z.object({
  documentId: z.string().uuid("Validation: Invalid document ID"),
});

async function assertAccessibleDealDocument(documentId: string) {
  const scope = await getServerVisibilityScope();
  const doc = await db.query.dealDocuments.findFirst({
    where: and(
      eq(dealDocuments.id, documentId),
      isNull(dealDocuments.deletedAt),
    ),
  });

  if (!doc) {
    throw new Error("Not found: Document not found or already deleted.");
  }

  const deal = await db.query.deals.findFirst({
    where: and(eq(deals.id, doc.dealId), buildDealScopeWhere(scope)),
    columns: { id: true },
  });

  if (!deal) {
    throw new Error("Forbidden: Access denied for this deal document.");
  }

  return { scope, doc };
}

export async function updateDealDocumentAction(
  input: z.infer<typeof UpdateDealDocumentSchema>,
) {
  return safeActionHandler(async () => {
    const parsed = UpdateDealDocumentSchema.parse(input);
    const { doc } = await assertAccessibleDealDocument(parsed.documentId);

    const [updated] = await db
      .update(dealDocuments)
      .set({
        fileName: sanitizeFileName(parsed.fileName),
        docType: parsed.docType,
      })
      .where(eq(dealDocuments.id, doc.id))
      .returning({
        id: dealDocuments.id,
        fileName: dealDocuments.fileName,
        docType: dealDocuments.docType,
      });

    revalidatePath(`/deals/${doc.dealId}`);
    return updated;
  });
}

export async function softDeleteDealDocumentAction(
  input: z.infer<typeof SoftDeleteDealDocumentSchema>,
) {
  return safeActionHandler(async () => {
    const parsed = SoftDeleteDealDocumentSchema.parse(input);
    const { scope, doc } = await assertAccessibleDealDocument(parsed.documentId);

    await db
      .update(dealDocuments)
      .set({
        deletedAt: new Date(),
        deletedBy: scope.profileId,
      })
      .where(eq(dealDocuments.id, doc.id));

    revalidatePath(`/deals/${doc.dealId}`);
    return { deleted: true };
  });
}
