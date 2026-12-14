"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, ilike, desc, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { underwritingRequests, clients, profiles } from "@/db/schema";
import {
  requireSession,
  assertAdmin,
  assertManagementOrAdmin,
  getServerVisibilityScope,
} from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

import { todayInKarachi } from "@/lib/notifications";
const MoneyStringSchema = z
  .string()
  .regex(/^\d+(\.\d{1,4})?$/, "Validation: Invalid currency format");

const CreateUnderwritingRequestSchema = z.object({
  clientId: z.string().uuid("Validation: Invalid client ID"),
  insuranceClass: z.enum([
    "motor",
    "health",
    "life",
    "fire",
    "marine",
    "engineering",
    "liability",
    "guarantee",
    "misc",
    "other",
  ]),
  product: z.string().trim().min(1, "Validation: Product name required"),
  estimatedPremium: MoneyStringSchema,
  agentId: z.string().uuid("Validation: Invalid agent ID").optional(),
});

const UpdateUnderwritingStatusSchema = z.object({
  requestId: z.string().uuid("Validation: Invalid request ID"),
  status: z.enum([
    "quotation_requested",
    "quotation_received",
    "information_required",
    "payment_pending",
    "completed",
    "won",
    "policy_issued",
  ]),
});

const RequirementStatusSchema = z.object({
  requestId: z.string().uuid("Validation: Invalid request ID"),
  requirementId: z.string().uuid("Validation: Invalid requirement ID"),
  status: z.enum(["pending", "received", "not_applicable", "rejected", "expired"]),
  notes: z.string().trim().max(500).optional(),
});

const AddRequirementSchema = z.object({
  requestId: z.string().uuid("Validation: Invalid request ID"),
  label: z.string().trim().min(2, "Validation: Requirement label is required").max(160),
  mandatory: z.boolean().default(true),
});

type UnderwritingRequestRow = {
  id: string;
  agent_id: string;
  team_id: string | null;
  insurance_class: string;
  status: string;
  request_no: string | null;
};

/** Same visibility rule as `updateUnderwritingStatusAction`, shared here. */
async function assertUnderwritingAccess(requestId: string) {
  const session = await requireSession();
  const scope = await getServerVisibilityScope();

  const result = await db.execute<UnderwritingRequestRow>(sql`
    SELECT id, agent_id, team_id, insurance_class, status, request_no
    FROM public.underwriting_requests
    WHERE id = ${requestId} AND deleted_at IS NULL
    LIMIT 1
  `);
  const request = result[0];
  if (!request) throw new Error("Not Found: Underwriting request does not exist.");

  if (!scope.all) {
    if (scope.role === "team_lead") {
      if (!request.team_id || !scope.ledTeamIds.includes(request.team_id)) {
        throw new Error("Forbidden: Access denied to this request.");
      }
    } else if (request.agent_id !== scope.profileId) {
      throw new Error("Forbidden: You can only update your own requests.");
    }
  }

  return { session, request };
}

async function logUnderwritingActivity(
  requestId: string,
  action: string,
  detail: string | null,
  actorId: string,
) {
  await db.execute(sql`
    INSERT INTO public.underwriting_activity (request_id, action, detail, actor_id)
    VALUES (${requestId}, ${action}, ${detail}, ${actorId})
  `);
}

/** Copies the class templates into the request checklist (no-op if present). */
async function seedUnderwritingRequirements(
  requestId: string,
  insuranceClass: string,
  actorId: string,
) {
  const inserted = await db.execute<{ id: string }>(sql`
    INSERT INTO public.underwriting_request_requirements
      (request_id, label, mandatory, sort_order, updated_by)
    SELECT ${requestId}, t.label, t.mandatory, t.sort_order, ${actorId}
    FROM public.underwriting_requirement_templates t
    WHERE lower(t.insurance_class::text) = lower(${insuranceClass})
    ON CONFLICT (request_id, label) DO NOTHING
    RETURNING id
  `);

  if (inserted.length > 0) {
    await logUnderwritingActivity(
      requestId,
      "requirements_initialised",
      `${inserted.length} checklist item(s) added from the ${insuranceClass} template.`,
      actorId,
    );
  }
  return inserted.length;
}

/**
 * Create a new underwriting request
 */
export async function createUnderwritingRequestAction(
  input: z.infer<typeof CreateUnderwritingRequestSchema>,
) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = CreateUnderwritingRequestSchema.parse(input);

    // Generate request number
    const requestNo = `UW-${Date.now().toString().slice(-8)}`;
    const requestDate = todayInKarachi();

    // Auto-assign to current user or specified agent
    const agentId = parsed.agentId || session.profileId;

    const [created] = await db
      .insert(underwritingRequests)
      .values({
        requestNo,
        clientId: parsed.clientId,
        insuranceClass: parsed.insuranceClass,
        product: parsed.product,
        estimatedPremium: parsed.estimatedPremium,
        agentId,
        teamId: session.teamId ?? undefined,
        requestDate,
        status: "quotation_requested",
      })
      .returning();

    await seedUnderwritingRequirements(created.id, parsed.insuranceClass, agentId);
    await logUnderwritingActivity(
      created.id,
      "request_created",
      `Request ${requestNo} created for ${parsed.product}.`,
      session.profileId,
    );

    revalidatePath("/operations/underwriting");
    revalidatePath(`/operations/underwriting/${created.id}`);
    return created;
  });
}

/**
 * Update underwriting request status
 */
export async function updateUnderwritingStatusAction(
  input: z.infer<typeof UpdateUnderwritingStatusSchema>,
) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = UpdateUnderwritingStatusSchema.parse(input);

    // Check access rights
    const request = await db.query.underwritingRequests.findFirst({
      where: eq(underwritingRequests.id, parsed.requestId),
    });

    if (!request) {
      throw new Error("Not Found: Underwriting request does not exist.");
    }

    // Scope check
    if (!scope.all) {
      if (scope.role === "team_lead") {
        if (!request.teamId || !scope.ledTeamIds.includes(request.teamId)) {
          throw new Error("Forbidden: Access denied to this request.");
        }
      } else if (scope.role === "do") {
        if (request.agentId !== scope.profileId) {
          throw new Error("Forbidden: You can only update your own requests.");
        }
      }
    }

    await db
      .update(underwritingRequests)
      .set({ status: parsed.status })
      .where(eq(underwritingRequests.id, parsed.requestId));

    await logUnderwritingActivity(
      parsed.requestId,
      "status_changed",
      `Status changed from ${request.status} to ${parsed.status}.`,
      scope.profileId,
    );

    revalidatePath("/operations/underwriting");
    revalidatePath(`/operations/underwriting/${parsed.requestId}`);
    return { success: true };
  });
}

/**
 * Get underwriting requests filtered by scope and search
 */
export async function getUnderwritingRequests(filters?: {
  search?: string;
  insuranceClass?: string;
  status?: string;
}) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();

    // Build where clause based on scope
    let whereClause;
    if (scope.all) {
      whereClause = undefined;
    } else if (scope.role === "team_lead") {
      whereClause =
        scope.ledTeamIds.length > 0
          ? inArray(underwritingRequests.teamId, scope.ledTeamIds)
          : sql`false`;
    } else {
      whereClause = eq(underwritingRequests.agentId, scope.profileId);
    }

    // Add filters
    const conditions = whereClause ? [whereClause] : [];

    if (filters?.insuranceClass) {
      conditions.push(eq(underwritingRequests.insuranceClass, filters.insuranceClass));
    }

    if (filters?.status) {
      conditions.push(eq(underwritingRequests.status, filters.status));
    }

    // Execute query
    const requests = await db
      .select({
        id: underwritingRequests.id,
        requestNo: underwritingRequests.requestNo,
        clientId: underwritingRequests.clientId,
        clientName: clients.fullName,
        clientCompany: clients.companyName,
        insuranceClass: underwritingRequests.insuranceClass,
        product: underwritingRequests.product,
        estimatedPremium: underwritingRequests.estimatedPremium,
        status: underwritingRequests.status,
        requestDate: underwritingRequests.requestDate,
        agentId: underwritingRequests.agentId,
        agentName: profiles.fullName,
        createdAt: underwritingRequests.createdAt,
      })
      .from(underwritingRequests)
      .leftJoin(clients, eq(underwritingRequests.clientId, clients.id))
      .leftJoin(profiles, eq(underwritingRequests.agentId, profiles.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(underwritingRequests.createdAt));

    // Apply search filter client-side (simple implementation)
    const filtered = filters?.search
      ? requests.filter(
          (r) =>
            r.requestNo?.toLowerCase().includes(filters.search!.toLowerCase()) ||
            r.clientName?.toLowerCase().includes(filters.search!.toLowerCase()) ||
            r.product?.toLowerCase().includes(filters.search!.toLowerCase()),
        )
      : requests;

    return filtered;
  });
}

/**
 * Get single underwriting request by ID
 */
export async function getUnderwritingRequestById(requestId: string) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();

    const request = await db.query.underwritingRequests.findFirst({
      where: eq(underwritingRequests.id, requestId),
      with: {
        client: true,
      },
    });

    if (!request) {
      throw new Error("Not Found: Underwriting request does not exist.");
    }

    // Scope check
    if (!scope.all) {
      if (
        scope.role === "team_lead" &&
        (!request.teamId || !scope.ledTeamIds.includes(request.teamId))
      ) {
        throw new Error("Forbidden: Access denied.");
      } else if (scope.role === "do" && request.agentId !== scope.profileId) {
        throw new Error("Forbidden: Access denied.");
      }
    }

    return request;
  });
}

type RequirementRow = {
  id: string;
  label: string;
  mandatory: boolean;
  status: "pending" | "received" | "not_applicable" | "rejected" | "expired";
  sort_order: number;
  notes: string | null;
  updated_at: string;
};

type ActivityRow = {
  id: string;
  action: string;
  detail: string | null;
  actor_name: string | null;
  created_at: string;
};

/** Checklist + timeline for the detail page (scope enforced). */
export async function getUnderwritingChecklist(requestId: string) {
  return safeActionHandler(async () => {
    const parsedId = z.string().uuid().parse(requestId);
    await assertUnderwritingAccess(parsedId);

    const requirements = await db.execute<RequirementRow>(sql`
      SELECT id, label, mandatory, status, sort_order, notes, updated_at
      FROM public.underwriting_request_requirements
      WHERE request_id = ${parsedId}
      ORDER BY sort_order, created_at
    `);

    const activity = await db.execute<ActivityRow>(sql`
      SELECT a.id, a.action, a.detail, p.full_name AS actor_name, a.created_at
      FROM public.underwriting_activity a
      LEFT JOIN public.profiles p ON p.id = a.actor_id
      WHERE a.request_id = ${parsedId}
      ORDER BY a.created_at DESC
      LIMIT 100
    `);

    return { requirements, activity };
  });
}

/** Load the insurance-class template into an empty checklist on demand. */
export async function ensureUnderwritingRequirementsAction(input: { requestId: string }) {
  return safeActionHandler(async () => {
    const parsed = z.object({ requestId: z.string().uuid() }).parse(input);
    const { session, request } = await assertUnderwritingAccess(parsed.requestId);

    const added = await seedUnderwritingRequirements(
      parsed.requestId,
      request.insurance_class,
      session.profileId,
    );

    revalidatePath(`/operations/underwriting/${parsed.requestId}`);
    return { added };
  });
}

export async function setUnderwritingRequirementStatusAction(
  input: z.infer<typeof RequirementStatusSchema>,
) {
  return safeActionHandler(async () => {
    const parsed = RequirementStatusSchema.parse(input);
    const { session } = await assertUnderwritingAccess(parsed.requestId);

    const updated = await db.execute<{ id: string; label: string }>(sql`
      UPDATE public.underwriting_request_requirements
      SET status = ${parsed.status},
          notes = ${parsed.notes || null},
          updated_by = ${session.profileId},
          updated_at = now()
      WHERE id = ${parsed.requirementId} AND request_id = ${parsed.requestId}
      RETURNING id, label
    `);

    const row = updated[0];
    if (!row) throw new Error("Not Found: Requirement does not exist on this request.");

    await logUnderwritingActivity(
      parsed.requestId,
      "requirement_updated",
      `${row.label} marked ${parsed.status}.`,
      session.profileId,
    );

    revalidatePath(`/operations/underwriting/${parsed.requestId}`);
    return { id: row.id, status: parsed.status };
  });
}

export async function addUnderwritingRequirementAction(
  input: z.infer<typeof AddRequirementSchema>,
) {
  return safeActionHandler(async () => {
    const parsed = AddRequirementSchema.parse(input);
    const { session } = await assertUnderwritingAccess(parsed.requestId);

    const inserted = await db.execute<{ id: string }>(sql`
      INSERT INTO public.underwriting_request_requirements
        (request_id, label, mandatory, sort_order, updated_by)
      VALUES (
        ${parsed.requestId},
        ${parsed.label},
        ${parsed.mandatory},
        COALESCE((
          SELECT max(sort_order) + 10
          FROM public.underwriting_request_requirements
          WHERE request_id = ${parsed.requestId}
        ), 10),
        ${session.profileId}
      )
      ON CONFLICT (request_id, label) DO NOTHING
      RETURNING id
    `);

    const row = inserted[0];
    if (!row) throw new Error("Validation: That requirement already exists on this request.");

    await logUnderwritingActivity(
      parsed.requestId,
      "requirement_added",
      `${parsed.label} added${parsed.mandatory ? " (mandatory)" : ""}.`,
      session.profileId,
    );

    revalidatePath(`/operations/underwriting/${parsed.requestId}`);
    return { id: row.id };
  });
}
type TemplateRow = {
  id: string;
  insurance_class: string;
  variant: string | null;
  label: string;
  mandatory: boolean;
  sort_order: number;
  active: boolean;
};

const TemplateClassSchema = z.enum([
  "motor",
  "health",
  "life",
  "fire",
  "marine",
  "engineering",
  "liability",
  "guarantee",
  "misc",
  "other",
]);

const CreateTemplateSchema = z.object({
  insuranceClass: TemplateClassSchema,
  variant: z.string().trim().max(40).optional(),
  label: z.string().trim().min(2, "Validation: Template label is required").max(160),
  mandatory: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

/** Templates for the checklist settings dialog (Admin/Management only). */
export async function getUnderwritingTemplates() {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    return db.execute<TemplateRow>(sql`
      SELECT id, insurance_class, variant, label, mandatory, sort_order, active
      FROM public.underwriting_requirement_templates
      ORDER BY insurance_class, sort_order, label
    `);
  });
}

export async function createUnderwritingTemplateAction(
  input: z.infer<typeof CreateTemplateSchema>,
) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const parsed = CreateTemplateSchema.parse(input);
    const variant = parsed.insuranceClass === "guarantee" ? parsed.variant || null : null;

    const inserted = await db.execute<{ id: string }>(sql`
      INSERT INTO public.underwriting_requirement_templates
        (insurance_class, variant, label, mandatory, sort_order, active)
      VALUES (
        ${parsed.insuranceClass},
        ${variant},
        ${parsed.label},
        ${parsed.mandatory},
        COALESCE(
          ${parsed.sortOrder ?? null},
          (
            SELECT max(t.sort_order) + 10
            FROM public.underwriting_requirement_templates t
            WHERE t.insurance_class = ${parsed.insuranceClass}
              AND COALESCE(t.variant, '') = COALESCE(${variant}, '')
          ),
          10
        ),
        true
      )
      RETURNING id
    `);

    revalidatePath("/operations/underwriting");
    return { id: inserted[0]?.id };
  });
}

export async function deleteUnderwritingTemplateAction(input: { id: string }) {
  return safeActionHandler(async () => {
    await assertManagementOrAdmin();
    const id = z.string().uuid("Validation: Invalid template ID").parse(input.id);
    await db.execute(sql`
      DELETE FROM public.underwriting_requirement_templates WHERE id = ${id}
    `);
    revalidatePath("/operations/underwriting");
    return { deleted: true };
  });
}
