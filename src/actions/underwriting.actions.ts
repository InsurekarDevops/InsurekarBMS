"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, ilike, desc, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { underwritingRequests, clients, profiles } from "@/db/schema";
import {
  requireSession,
  assertAdmin,
  getServerVisibilityScope,
} from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const MoneyStringSchema = z
  .string()
  .regex(/^\d+(\.\d{1,4})?$/, "Validation: Invalid currency format");

const CreateUnderwritingRequestSchema = z.object({
  clientId: z.string().uuid("Validation: Invalid client ID"),
  insuranceClass: z.enum([
    "marine",
    "fire",
    "engineering",
    "health",
    "motor",
    "miscellaneous",
    "guarantee",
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
    const requestDate = new Date().toISOString().split("T")[0];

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

    revalidatePath("/operations/underwriting");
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
            r.product?.toLowerCase().includes(filters.search!.toLowerCase())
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
      if (scope.role === "team_lead" && (!request.teamId || !scope.ledTeamIds.includes(request.teamId))) {
        throw new Error("Forbidden: Access denied.");
      } else if (scope.role === "do" && request.agentId !== scope.profileId) {
        throw new Error("Forbidden: Access denied.");
      }
    }

    return request;
  });
}
