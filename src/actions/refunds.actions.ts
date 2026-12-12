"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import Decimal from "decimal.js";
import { db } from "@/db";
import { refundDocuments, refundRemarks, refunds } from "@/db/schema";
import { assertManagementOrAdmin, assertPermission } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import { deleteObjectFromR2 } from "@/lib/services/r2-storage.service";

const REFUNDS_PATH = "/operations/refunds";

const MoneySchema = z
  .string()
  .trim()
  .min(1, "Validation: Amount is required.")
  .refine((value) => {
    try {
      return new Decimal(value).gte(0) && new Decimal(value).decimalPlaces() <= 2;
    } catch {
      return false;
    }
  }, "Validation: Amount must be a positive number with up to 2 decimals.");

const DateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid date.");

const RefundDetailsSchema = z.object({
  name: z.string().trim().min(1, "Validation: Name is required.").max(160),
  policyNo: z.string().trim().min(1, "Validation: Policy number is required.").max(80),
  agentName: z.string().trim().max(160).optional().nullable(),
  premium: MoneySchema,
  doName: z.string().trim().max(160).optional().nullable(),
  refunded: MoneySchema.optional(),
  refundProcessDate: DateSchema.optional().nullable(),
});

const RefundStatusSchema = z.enum(["paid", "not_paid"]);

/** Refund rows the caller may see: everything for Admin/Management, own rows otherwise. */
function refundVisibilityWhere(session: { profileId: string; role: string }) {
  return session.role === "admin" || session.role === "management"
    ? undefined
    : eq(refunds.doUserId, session.profileId);
}

/**
 * Add one refund. `do_user_id` is resolved by the database trigger, so a
 * renamed profile stays in sync and a duplicate DO name leaves it unlinked.
 */
export async function createRefundAction(input: z.infer<typeof RefundDetailsSchema>) {
  return safeActionHandler(async () => {
    await assertPermission("refunds.add", "add");
    const parsed = RefundDetailsSchema.parse(input);
    const duplicate = await db.query.refunds.findFirst({
      where: sql`lower(btrim(${refunds.policyNo})) = lower(btrim(${parsed.policyNo}))`,
      columns: { id: true },
    });
    if (duplicate) throw new Error("Validation: This policy number already exists in refunds.");

    const [created] = await db
      .insert(refunds)
      .values({
        name: parsed.name,
        policyNo: parsed.policyNo,
        agentName: parsed.agentName || null,
        premium: new Decimal(parsed.premium).toFixed(2),
        doName: parsed.doName || null,
        refunded: new Decimal(parsed.refunded ?? "0").toFixed(2),
        status: "not_paid",
        refundProcessDate: parsed.refundProcessDate || null,
      })
      .returning({ id: refunds.id, srNo: refunds.srNo });

    revalidatePath(REFUNDS_PATH);
    return created;
  });
}

export async function updateRefundDetailsAction(input: {
  id: string;
  values: z.infer<typeof RefundDetailsSchema>;
}) {
  return safeActionHandler(async () => {
    const session = await assertPermission("refunds.edit", "edit");
    const id = z.string().uuid().parse(input.id);
    const parsed = RefundDetailsSchema.parse(input.values);

    const existing = await db.query.refunds.findFirst({
      where: and(eq(refunds.id, id), refundVisibilityWhere(session)),
      columns: { id: true },
    });
    if (!existing) throw new Error("Not found: Refund does not exist.");

    const duplicate = await db.query.refunds.findFirst({
      where: and(
        sql`lower(btrim(${refunds.policyNo})) = lower(btrim(${parsed.policyNo}))`,
        sql`${refunds.id} <> ${id}`,
      ),
      columns: { id: true },
    });
    if (duplicate) throw new Error("Validation: This policy number already exists in refunds.");

    await db
      .update(refunds)
      .set({
        name: parsed.name,
        policyNo: parsed.policyNo,
        agentName: parsed.agentName || null,
        premium: new Decimal(parsed.premium).toFixed(2),
        doName: parsed.doName || null,
        refunded: new Decimal(parsed.refunded ?? "0").toFixed(2),
        refundProcessDate: parsed.refundProcessDate || null,
      })
      .where(eq(refunds.id, id));

    revalidatePath(REFUNDS_PATH);
    return true;
  });
}

/** Status-only change, so `refunds.status` can be granted without edit rights. */
export async function updateRefundStatusAction(input: {
  id: string;
  status: z.infer<typeof RefundStatusSchema>;
  refunded?: string;
  refundProcessDate?: string | null;
}) {
  return safeActionHandler(async () => {
    const session = await assertPermission("refunds.status", "edit");
    const id = z.string().uuid().parse(input.id);
    const status = RefundStatusSchema.parse(input.status);
    const refunded = input.refunded === undefined ? undefined : MoneySchema.parse(input.refunded);
    const processDate =
      input.refundProcessDate === undefined
        ? undefined
        : input.refundProcessDate === null || input.refundProcessDate === ""
          ? null
          : DateSchema.parse(input.refundProcessDate);

    const existing = await db.query.refunds.findFirst({
      where: and(eq(refunds.id, id), refundVisibilityWhere(session)),
      columns: { id: true },
    });
    if (!existing) throw new Error("Not found: Refund does not exist.");

    await db
      .update(refunds)
      .set({
        status,
        ...(refunded === undefined ? {} : { refunded: new Decimal(refunded).toFixed(2) }),
        ...(processDate === undefined ? {} : { refundProcessDate: processDate }),
      })
      .where(eq(refunds.id, id));

    revalidatePath(REFUNDS_PATH);
    return true;
  });
}

export async function deleteRefundAction(input: { id: string }) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const id = z.string().uuid().parse(input.id);

    const docs = await db
      .select({ storagePath: refundDocuments.storagePath })
      .from(refundDocuments)
      .where(eq(refundDocuments.refundId, id));

    await db.delete(refunds).where(eq(refunds.id, id));

    // Storage cleanup is best-effort; the metadata rows cascade with the refund.
    for (const doc of docs) {
      try {
        await deleteObjectFromR2(doc.storagePath);
      } catch (error) {
        console.error("[refunds] could not delete object", doc.storagePath, error);
      }
    }

    revalidatePath(REFUNDS_PATH);
    return true;
  });
}

const ImportRowSchema = RefundDetailsSchema;

/**
 * Bulk import parsed from the client-side `parseRefundSheet`. The same Zod
 * rules run again here, and duplicates are skipped by the unique policy index,
 * so a double submit cannot create repeated rows.
 */
export async function importRefundsAction(input: {
  rows: Array<z.infer<typeof ImportRowSchema>>;
}) {
  return safeActionHandler(async () => {
    await assertPermission("refunds.import", "add");
    const rows = z.array(ImportRowSchema).min(1).max(2000).parse(input.rows);

    const batchId = crypto.randomUUID();
    const inserted = await db.execute<{ count: string }>(sql`
      WITH payload AS (
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
          AS x(name text, "policyNo" text, "agentName" text, premium text, "doName" text, refunded text, "refundProcessDate" text)
      ), added AS (
        INSERT INTO public.refunds (name, policy_no, agent_name, premium, do_name, refunded, status, refund_process_date, import_batch)
        SELECT name, "policyNo", "agentName", COALESCE(NULLIF(premium, '')::numeric, 0),
               "doName", COALESCE(NULLIF(refunded, '')::numeric, 0), 'not_paid',
               NULLIF("refundProcessDate", '')::date, ${batchId}::uuid
        FROM payload
        ON CONFLICT DO NOTHING
        RETURNING 1
      )
      SELECT count(*)::text AS count FROM added
    `);

    revalidatePath(REFUNDS_PATH);
    return { batchId, inserted: Number(inserted[0]?.count ?? 0), skipped: rows.length - Number(inserted[0]?.count ?? 0) };
  });
}

export async function getRefundRemarksAction(input: { id: string }) {
  return safeActionHandler(async () => {
    const session = await assertPermission("refunds.view", "view");
    const id = z.string().uuid().parse(input.id);

    const existing = await db.query.refunds.findFirst({
      where: and(eq(refunds.id, id), refundVisibilityWhere(session)),
      columns: { id: true },
    });
    if (!existing) throw new Error("Not found: Refund does not exist.");

    const [row] = await db
      .select({ remarks: refundRemarks.remarks, updatedAt: refundRemarks.updatedAt })
      .from(refundRemarks)
      .where(eq(refundRemarks.refundId, id));

    return { remarks: row?.remarks ?? "", updatedAt: row?.updatedAt ?? null };
  });
}

export async function saveRefundRemarksAction(input: { id: string; remarks: string }) {
  return safeActionHandler(async () => {
    const session = await assertPermission("refunds.edit", "edit");
    const id = z.string().uuid().parse(input.id);
    const remarks = z.string().trim().max(4000).parse(input.remarks);

    const existing = await db.query.refunds.findFirst({
      where: and(eq(refunds.id, id), refundVisibilityWhere(session)),
      columns: { id: true },
    });
    if (!existing) throw new Error("Not found: Refund does not exist.");

    await db
      .insert(refundRemarks)
      .values({ refundId: id, remarks: remarks || null })
      .onConflictDoUpdate({
        target: refundRemarks.refundId,
        set: { remarks: remarks || null, updatedAt: new Date() },
      });

    revalidatePath(REFUNDS_PATH);
    return true;
  });
}

export async function deleteRefundDocumentAction(input: { id: string }) {
  return safeActionHandler(async () => {
    const session = await assertPermission("refunds.edit", "edit");
    const id = z.string().uuid().parse(input.id);

    const [doc] = await db
      .select({
        storagePath: refundDocuments.storagePath,
        refundId: refundDocuments.refundId,
      })
      .from(refundDocuments)
      .where(eq(refundDocuments.id, id));
    if (!doc) throw new Error("Not found: Document does not exist.");

    const refund = await db.query.refunds.findFirst({
      where: and(eq(refunds.id, doc.refundId), refundVisibilityWhere(session)),
      columns: { id: true },
    });
    if (!refund) throw new Error("Forbidden: Access denied to this refund document.");

    await db.delete(refundDocuments).where(eq(refundDocuments.id, id));
    try {
      await deleteObjectFromR2(doc.storagePath);
    } catch (error) {
      console.error("[refunds] could not delete object", doc.storagePath, error);
    }

    revalidatePath(REFUNDS_PATH);
    return true;
  });
}

/** Documents for one refund, visibility-scoped. Used by the documents dialog. */
export async function listRefundDocumentsAction(input: { id: string }) {
  return safeActionHandler(async () => {
    const session = await assertPermission("refunds.view", "view");
    const id = z.string().uuid().parse(input.id);

    const refund = await db.query.refunds.findFirst({
      where: and(eq(refunds.id, id), refundVisibilityWhere(session)),
      columns: { id: true },
    });
    if (!refund) throw new Error("Not found: Refund does not exist.");

    return db
      .select({
        id: refundDocuments.id,
        documentType: refundDocuments.documentType,
        fileName: refundDocuments.fileName,
        storagePath: refundDocuments.storagePath,
        createdAt: refundDocuments.createdAt,
      })
      .from(refundDocuments)
      .where(eq(refundDocuments.refundId, id))
      .orderBy(refundDocuments.createdAt);
  });
}
