"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { clients } from "@/db/schema";
import {
  assertAdmin,
  assertManagementOrAdmin,
  getServerVisibilityScope,
  requireSession,
} from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import {
  CreateClientSchema,
  UpdateClientDeltaSchema,
  type ClientDeltaChanges,
} from "@/lib/client-edit";

/** Only the changed fields, as accepted by {@link updateClientDeltaAction}. */
export type { ClientDeltaChanges };

export async function createClientAction(input: z.infer<typeof CreateClientSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const scope = await getServerVisibilityScope();
    const parsed = CreateClientSchema.parse(input);

    // A Team Lead's own lead belongs to them (and to one of the teams they
    // lead when possible) instead of mixing into a team they do not manage.
    const ledTeamId =
      session.role === "team_lead"
        ? scope.ledTeamIds.includes(session.teamId ?? "")
          ? session.teamId
          : (scope.ledTeamIds[0] ?? session.teamId)
        : session.teamId;

    const [created] = await db
      .insert(clients)
      .values({
        clientType: parsed.clientType,
        companyName: parsed.companyName,
        fullName: parsed.fullName || null,
        cnic: parsed.cnic || null,
        ntn: parsed.ntn || null,
        phone: parsed.phone || null,
        email: parsed.email || null,
        address: parsed.address || null,
        city: parsed.city || null,
        industry: parsed.industry || null,
        notes: parsed.notes || null,
        renewalDate: parsed.renewalDate || null,
        pocName: parsed.pocName || null,
        pocNumber: parsed.pocNumber || null,
        pocEmail: parsed.pocEmail || null,
        pocDesignation: parsed.pocDesignation || null,
        pocDepartment: parsed.pocDepartment || null,
        pocAddress: parsed.pocAddress || null,
        doId: session.role === "do" || session.role === "team_lead" ? session.profileId : null,
        teamLeadId: session.role === "team_lead" ? session.profileId : null,
        teamId: ledTeamId,
        createdBy: session.profileId,
      })
      .returning();

    revalidatePath("/clients");
    return created;
  });
}

/**
 * Edits submit only changed fields while preserving ownership, permissions,
 * and linked deal data (per AGENTS.md). Client contact details are
 * Admin/Management data: a DO can read their client but cannot rewrite it.
 */
export async function updateClientDeltaAction(input: z.infer<typeof UpdateClientDeltaSchema>) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const scope = await getServerVisibilityScope();
    const parsed = UpdateClientDeltaSchema.parse(input);

    if (Object.keys(parsed.changes).length === 0) {
      return { updated: false, id: parsed.id };
    }

    const whereClause = scope.all
      ? eq(clients.id, parsed.id)
      : scope.role === "team_lead"
        ? scope.ledTeamIds.length > 0
          ? and(eq(clients.id, parsed.id), inArray(clients.teamId, scope.ledTeamIds))
          : sql`false`
        : and(eq(clients.id, parsed.id), eq(clients.doId, scope.profileId));

    // Empty text inputs mean "clear this field", not the literal "".
    const patch: Record<string, unknown> = { ...parsed.changes };
    for (const key of [
      "fullName",
      "cnic",
      "ntn",
      "phone",
      "email",
      "address",
      "city",
      "industry",
      "notes",
      "renewalDate",
      "pocName",
      "pocNumber",
      "pocEmail",
      "pocDesignation",
      "pocDepartment",
      "pocAddress",
    ]) {
      if (patch[key] === "") patch[key] = null;
    }

    const [updated] = await db
      .update(clients)
      .set({
        ...(patch as Partial<typeof clients.$inferInsert>),
        updatedAt: new Date(),
      })
      .where(whereClause)
      .returning();

    if (!updated) {
      throw new Error("Forbidden: Client not found or access denied.");
    }

    revalidatePath("/clients");
    return { updated: true, client: updated };
  });
}

export async function deleteClientAction(clientId: string) {
  return safeActionHandler(async () => {
    await assertAdmin();
    const id = z.string().uuid("Validation: Invalid client ID").parse(clientId);

    const [linked] = (await db.execute(sql`
      SELECT
        EXISTS(SELECT 1 FROM public.deals WHERE client_id = ${id} AND deleted_at IS NULL) AS has_deals,
        EXISTS(SELECT 1 FROM public.tasks WHERE client_id = ${id}) AS has_tasks,
        EXISTS(SELECT 1 FROM public.tickets WHERE client_id = ${id}) AS has_tickets,
        EXISTS(SELECT 1 FROM public.renewal_reminders WHERE client_id = ${id} AND deleted_at IS NULL) AS has_reminders
    `)) as Array<{
      has_deals?: boolean;
      has_tasks?: boolean;
      has_tickets?: boolean;
      has_reminders?: boolean;
    }>;

    if (linked?.has_deals || linked?.has_tasks || linked?.has_tickets || linked?.has_reminders) {
      throw new Error("Validation: Client has linked records and cannot be deleted.");
    }

    try {
      await db.delete(clients).where(eq(clients.id, id));
    } catch (err: unknown) {
      const e = err as { code?: string; cause?: { code?: string } };
      if (e?.code === "23503" || e?.cause?.code === "23503") {
        throw new Error("Validation: Client has linked records and cannot be deleted.");
      }
      throw err;
    }

    revalidatePath("/clients");
    revalidatePath("/dashboard");
    return { deleted: true, id };
  });
}
