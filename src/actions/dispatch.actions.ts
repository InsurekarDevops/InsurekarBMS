"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import Decimal from "decimal.js";
import { db } from "@/db";
import { dispatchRecords } from "@/db/schema";
import { assertPermission } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const DISPATCH_PATH = "/operations/dispatch";

const OptionalText = (max: number) => z.string().trim().max(max).optional().nullable();

/** Cheque-only fields must be blank for every other document type. */
const DispatchInputSchema = z.object({
  recordKind: z.enum(["dispatched", "received"]),
  documentStatus: z.enum(["dispatched", "received"]),
  clientId: z.string().uuid().optional().nullable(),
  clientName: z.string().trim().max(200).optional().nullable(),
  dispatchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Invalid dispatch date."),
  trackingNumber: OptionalText(120),
  documentType: z.string().trim().min(1, "Validation: Document type is required.").max(120),
  description: OptionalText(500),
  dispatcherName: OptionalText(160),
  receiverName: OptionalText(160),
  cardCount: z.number().int().min(0).max(100000).optional().nullable(),
  chequeNumber: OptionalText(60),
  chequePayee: OptionalText(160),
  chequeAmount: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((value) => {
      if (!value) return true;
      try {
        return new Decimal(value).gte(0) && new Decimal(value).decimalPlaces() <= 2;
      } catch {
        return false;
      }
    }, "Validation: Cheque amount must be a positive number with up to 2 decimals."),
  chequeStatus: OptionalText(60),
});

function normalise(parsed: z.infer<typeof DispatchInputSchema>) {
  if (!parsed.clientId && !parsed.clientName) {
    throw new Error("Validation: Select a client or enter a client name.");
  }
  const isCheque = parsed.documentType.toLowerCase().includes("cheque");
  return {
    recordKind: parsed.recordKind,
    documentStatus: parsed.documentStatus,
    clientId: parsed.clientId || null,
    clientName: parsed.clientName || null,
    dispatchDate: parsed.dispatchDate,
    trackingNumber: parsed.trackingNumber || null,
    documentType: parsed.documentType,
    description: parsed.description || null,
    dispatcherName: parsed.dispatcherName || null,
    receiverName: parsed.receiverName || null,
    cardCount: parsed.cardCount ?? null,
    chequeNumber: isCheque ? parsed.chequeNumber || null : null,
    chequePayee: isCheque ? parsed.chequePayee || null : null,
    chequeAmount:
      isCheque && parsed.chequeAmount ? new Decimal(parsed.chequeAmount).toFixed(2) : null,
    chequeStatus: isCheque ? parsed.chequeStatus || null : null,
  };
}

export async function createDispatchRecordAction(input: z.infer<typeof DispatchInputSchema>) {
  return safeActionHandler(async () => {
    const session = await assertPermission("operations.dispatch", "add");
    const parsed = DispatchInputSchema.parse(input);
    const values = normalise(parsed);

    const [created] = await db
      .insert(dispatchRecords)
      .values({ ...values, createdBy: session.profileId })
      .returning({ id: dispatchRecords.id });

    revalidatePath(DISPATCH_PATH);
    return created;
  });
}

export async function updateDispatchRecordAction(
  input: z.infer<typeof DispatchInputSchema> & { id: string },
) {
  return safeActionHandler(async () => {
    const session = await assertPermission("operations.dispatch", "edit");
    const id = z.string().uuid().parse(input.id);
    const parsed = DispatchInputSchema.parse(input);
    const values = normalise(parsed);

    const existing = await db.query.dispatchRecords.findFirst({
      where: eq(dispatchRecords.id, id),
      columns: { id: true },
    });
    if (!existing) throw new Error("Not found: Dispatch record does not exist.");

    await db
      .update(dispatchRecords)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(dispatchRecords.id, id));

    // `session` is only used for the permission check itself; writes are
    // attributed by `created_by`, which must not change on edit.
    void session;

    revalidatePath(DISPATCH_PATH);
    return true;
  });
}

export async function deleteDispatchRecordAction(input: { id: string }) {
  return safeActionHandler(async () => {
    await assertPermission("operations.dispatch", "delete");
    const id = z.string().uuid().parse(input.id);

    const existing = await db.query.dispatchRecords.findFirst({
      where: eq(dispatchRecords.id, id),
      columns: { id: true },
    });
    if (!existing) throw new Error("Not found: Dispatch record does not exist.");

    await db.delete(dispatchRecords).where(eq(dispatchRecords.id, id));
    revalidatePath(DISPATCH_PATH);
    return true;
  });
}
