"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, desc } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/db";
import { tickets, profiles } from "@/db/schema";
import {
  requireSession,
  assertAdmin,
  assertManagementOrAdmin,
  getServerVisibilityScope,
} from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";

const CreateTicketSchema = z.object({
  subject: z.string().trim().min(5, "Validation: Subject must be at least 5 characters"),
  description: z.string().trim().optional(),
  department: z
    .enum(["operations", "accounts", "tech_support", "general"])
    .default("operations"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  assignedTo: z.string().uuid().optional(),
});

const UpdateTicketStatusSchema = z.object({
  ticketId: z.string().uuid("Validation: Invalid ticket ID"),
  status: z.enum(["new", "open", "in_progress", "waiting", "resolved", "closed"]),
});

/**
 * Create a new ticket
 */
export async function createTicketAction(
  input: z.infer<typeof CreateTicketSchema>,
) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = CreateTicketSchema.parse(input);

    const ticketNumber = `TKT-${Date.now().toString().slice(-8)}`;

    const [created] = await db
      .insert(tickets)
      .values({
        ticketNumber,
        subject: parsed.subject,
        description: parsed.description,
        department: parsed.department,
        priority: parsed.priority,
        status: "new",
        assignedTo: parsed.assignedTo ?? null,
        assignedTeamId: session.teamId ?? undefined,
        createdBy: session.profileId,
      })
      .returning();

    revalidatePath("/tickets");
    return created;
  });
}

/**
 * Update ticket status
 */
export async function updateTicketStatusAction(
  input: z.infer<typeof UpdateTicketStatusSchema>,
) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = UpdateTicketStatusSchema.parse(input);

    // Check access rights
    const ticket = await db.query.tickets.findFirst({
      where: eq(tickets.id, parsed.ticketId),
    });

    if (!ticket) {
      throw new Error("Not Found: Ticket does not exist.");
    }

    // Scope check
    if (!scope.all) {
      if (scope.role === "team_lead") {
        if (ticket.assignedTeamId !== scope.teamId) {
          throw new Error("Forbidden: Access denied to this ticket.");
        }
      } else if (scope.role === "do") {
        if (ticket.createdBy !== scope.profileId) {
          throw new Error("Forbidden: You can only update your own tickets.");
        }
      }
    }

    await db
      .update(tickets)
      .set({ status: parsed.status, updatedAt: new Date() })
      .where(eq(tickets.id, parsed.ticketId));

    revalidatePath("/tickets");
    revalidatePath(`/tickets/${parsed.ticketId}`);
    return { success: true };
  });
}

/**
 * Get tickets filtered by scope (mine/team/all)
 */
export async function getTickets(view: "mine" | "team" | "all" = "mine") {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();

    // Build where clause based on view and scope
    let whereClause;

    if (view === "all") {
      // All tickets - only for Admin/Management
      if (!scope.all) {
        throw new Error("Forbidden: All tickets view requires Admin/Management role.");
      }
      whereClause = undefined;
    } else if (view === "team") {
      // Team tickets - for Team Lead or above
      if (scope.role === "do") {
        throw new Error("Forbidden: Team view requires Team Lead or above.");
      }
      whereClause = eq(tickets.assignedTeamId, scope.teamId!);
    } else {
      // Mine - tickets created by current user
      whereClause = eq(tickets.createdBy, scope.profileId);
    }

    const assignee = alias(profiles, "assignee");
    const creator = alias(profiles, "creator");

    // Execute query
    const ticketsList = await db
      .select({
        id: tickets.id,
        ticketNumber: tickets.ticketNumber,
        subject: tickets.subject,
        description: tickets.description,
        department: tickets.department,
        priority: tickets.priority,
        status: tickets.status,
        assignedTo: tickets.assignedTo,
        assignedName: assignee.fullName,
        createdBy: tickets.createdBy,
        creatorName: creator.fullName,
        createdAt: tickets.createdAt,
        updatedAt: tickets.updatedAt,
      })
      .from(tickets)
      .leftJoin(assignee, eq(tickets.assignedTo, assignee.id))
      .leftJoin(creator, eq(tickets.createdBy, creator.id))
      .where(whereClause)
      .orderBy(desc(tickets.createdAt));

    return ticketsList;
  });
}

/**
 * Get single ticket by ID
 */
export async function getTicketById(ticketId: string) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();

    const ticket = await db.query.tickets.findFirst({
      where: eq(tickets.id, ticketId),
    });

    if (!ticket) {
      throw new Error("Not Found: Ticket does not exist.");
    }

    // Scope check
    if (!scope.all) {
      if (scope.role === "team_lead" && ticket.assignedTeamId !== scope.teamId) {
        throw new Error("Forbidden: Access denied.");
      } else if (scope.role === "do" && ticket.createdBy !== scope.profileId) {
        throw new Error("Forbidden: Access denied.");
      }
    }

    return ticket;
  });
}
