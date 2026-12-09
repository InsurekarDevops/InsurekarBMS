"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/db";
import { profiles, ticketMessages, tickets } from "@/db/schema";
import { getServerVisibilityScope, requireSession } from "@/lib/rbac";
import { safeActionHandler } from "@/lib/safe-action";
import {
  buildTicketNumber,
  canDeleteTicket,
  canUpdateTicketStatus,
  canViewTicket,
  computeSlaDueAt,
  isUniqueViolation,
  TICKET_DEPARTMENTS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from "@/lib/service-desk";

const CreateTicketSchema = z.object({
  subject: z.string().trim().min(5, "Validation: Subject must be at least 5 characters").max(200),
  description: z.string().trim().max(5000).optional(),
  department: z.enum(TICKET_DEPARTMENTS).default("operations"),
  priority: z.enum(TICKET_PRIORITIES).default("medium"),
  assignedTo: z.string().uuid().optional(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Due date must be YYYY-MM-DD")
    .optional(),
  clientId: z.string().uuid().optional(),
  dealId: z.string().uuid().optional(),
});

const UpdateTicketStatusSchema = z.object({
  ticketId: z.string().uuid("Validation: Invalid ticket ID"),
  status: z.enum(TICKET_STATUSES),
});

const AddTicketReplySchema = z.object({
  ticketId: z.string().uuid("Validation: Invalid ticket ID"),
  message: z.string().trim().min(1, "Validation: Reply cannot be empty").max(5000),
});

const DeleteTicketSchema = z.object({
  ticketId: z.string().uuid("Validation: Invalid ticket ID"),
  reason: z.string().trim().max(500).optional(),
});

type NewTicketValues = typeof tickets.$inferInsert;
type TicketRow = typeof tickets.$inferSelect;

async function insertTicketOnce(values: Omit<NewTicketValues, "ticketNumber">): Promise<TicketRow> {
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const [created] = await db
        .insert(tickets)
        .values({ ...values, ticketNumber: buildTicketNumber() })
        .returning();

      if (created) return created;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      lastError = error;
    }
  }

  throw lastError ?? new Error("Duplicate ticket number. Please retry.");
}

/**
 * Create a new ticket with a priority-based SLA clock.
 */
export async function createTicketAction(input: z.infer<typeof CreateTicketSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = CreateTicketSchema.parse(input);

    const created = await insertTicketOnce({
      subject: parsed.subject,
      description: parsed.description ?? null,
      department: parsed.department,
      priority: parsed.priority,
      status: "new",
      assignedTo: parsed.assignedTo ?? null,
      assignedTeamId: session.teamId ?? null,
      dueDate: parsed.dueDate ?? null,
      slaDueAt: computeSlaDueAt(parsed.priority),
      clientId: parsed.clientId ?? null,
      dealId: parsed.dealId ?? null,
      createdBy: session.profileId,
    });

    revalidatePath("/tickets");
    revalidatePath("/tickets/all");
    revalidatePath("/tickets/mine");
    revalidatePath("/tickets/team");
    revalidatePath("/tickets/sla");
    revalidatePath("/tickets/reports");
    return created;
  });
}

/**
 * Update ticket status, maintaining resolved/closed timestamps.
 */
export async function updateTicketStatusAction(input: z.infer<typeof UpdateTicketStatusSchema>) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = UpdateTicketStatusSchema.parse(input);

    const ticket = await db.query.tickets.findFirst({
      where: and(eq(tickets.id, parsed.ticketId), isNull(tickets.deletedAt)),
    });

    if (!ticket) {
      throw new Error("Not Found: Ticket does not exist.");
    }

    if (!canUpdateTicketStatus(scope, ticket)) {
      throw new Error("Forbidden: Access denied to this ticket.");
    }

    const now = new Date();
    const patch: Partial<NewTicketValues> = {
      status: parsed.status,
      updatedAt: now,
    };

    if (parsed.status === "resolved") patch.resolvedAt = now;
    if (parsed.status === "closed") patch.closedAt = now;
    if (
      parsed.status === "new" ||
      parsed.status === "open" ||
      parsed.status === "in_progress" ||
      parsed.status === "waiting"
    ) {
      patch.resolvedAt = null;
      patch.closedAt = null;
    }

    await db.update(tickets).set(patch).where(eq(tickets.id, parsed.ticketId));

    revalidatePath("/tickets");
    revalidatePath("/tickets/all");
    revalidatePath("/tickets/mine");
    revalidatePath("/tickets/team");
    revalidatePath("/tickets/sla");
    revalidatePath("/tickets/reports");
    revalidatePath(`/tickets/${parsed.ticketId}`);
    return { success: true };
  });
}

/**
 * Get tickets filtered by scope (mine/team/all). Soft-deleted tickets are
 * always excluded.
 */
export async function getTickets(view: "mine" | "team" | "all" = "mine") {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const active = isNull(tickets.deletedAt);
    let whereClause;

    if (view === "all") {
      if (!scope.all) {
        throw new Error("Forbidden: All tickets view requires Admin/Management role.");
      }
      whereClause = active;
    } else if (view === "team") {
      if (!scope.all && scope.role !== "team_lead") {
        throw new Error("Forbidden: Team view requires Team Lead or above.");
      }

      const teamIds =
        scope.role === "team_lead"
          ? scope.ledTeamIds.length > 0
            ? scope.ledTeamIds
            : scope.teamId
              ? [scope.teamId]
              : []
          : [];

      if (scope.all) {
        // Supervisory roles do not belong to a single team, so show every
        // ticket that has been routed to a team.
        whereClause = and(active, isNotNull(tickets.assignedTeamId));
      } else if (teamIds.length > 0) {
        whereClause = and(active, inArray(tickets.assignedTeamId, teamIds));
      } else {
        whereClause = and(active, sql`false`);
      }
    } else {
      whereClause = and(active, eq(tickets.createdBy, scope.profileId));
    }

    const assignee = alias(profiles, "assignee");
    const creator = alias(profiles, "creator");

    return db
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
        dueDate: tickets.dueDate,
        slaDueAt: tickets.slaDueAt,
        createdAt: tickets.createdAt,
        updatedAt: tickets.updatedAt,
      })
      .from(tickets)
      .leftJoin(assignee, eq(tickets.assignedTo, assignee.id))
      .leftJoin(creator, eq(tickets.createdBy, creator.id))
      .where(whereClause)
      .orderBy(desc(tickets.createdAt));
  });
}

/**
 * Get a single, non-deleted ticket by ID with visibility enforcement.
 */
export async function getTicketById(ticketId: string) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();

    const ticket = await db.query.tickets.findFirst({
      where: and(eq(tickets.id, ticketId), isNull(tickets.deletedAt)),
    });

    if (!ticket) {
      throw new Error("Not Found: Ticket does not exist.");
    }

    if (!canViewTicket(scope, ticket)) {
      throw new Error("Forbidden: Access denied.");
    }

    return ticket;
  });
}

/**
 * Append a reply to the ticket conversation thread.
 */
export async function addTicketReplyAction(input: z.infer<typeof AddTicketReplySchema>) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = AddTicketReplySchema.parse(input);

    const ticket = await db.query.tickets.findFirst({
      where: and(eq(tickets.id, parsed.ticketId), isNull(tickets.deletedAt)),
    });

    if (!ticket) {
      throw new Error("Not Found: Ticket does not exist.");
    }

    if (!canViewTicket(scope, ticket)) {
      throw new Error("Forbidden: Access denied to this ticket.");
    }

    const [created] = await db
      .insert(ticketMessages)
      .values({
        ticketId: parsed.ticketId,
        message: parsed.message,
        createdBy: scope.profileId,
      })
      .returning();

    await db.update(tickets).set({ updatedAt: new Date() }).where(eq(tickets.id, parsed.ticketId));

    revalidatePath(`/tickets/${parsed.ticketId}`);
    revalidatePath("/tickets");
    return created;
  });
}

/**
 * Soft-delete a ticket so financial/audit history is never lost.
 */
export async function deleteTicketAction(input: z.infer<typeof DeleteTicketSchema>) {
  return safeActionHandler(async () => {
    const scope = await getServerVisibilityScope();
    const parsed = DeleteTicketSchema.parse(input);

    const ticket = await db.query.tickets.findFirst({
      where: and(eq(tickets.id, parsed.ticketId), isNull(tickets.deletedAt)),
    });

    if (!ticket) {
      throw new Error("Not Found: Ticket does not exist.");
    }

    if (!canDeleteTicket(scope, ticket)) {
      throw new Error("Forbidden: You cannot delete this ticket.");
    }

    await db
      .update(tickets)
      .set({
        deletedAt: new Date(),
        deletedBy: scope.profileId,
        deleteReason: parsed.reason ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(tickets.id, parsed.ticketId), isNull(tickets.deletedAt)));

    revalidatePath("/tickets");
    revalidatePath("/tickets/all");
    revalidatePath("/tickets/mine");
    revalidatePath("/tickets/team");
    revalidatePath("/tickets/sla");
    revalidatePath("/tickets/reports");
    return { deleted: true };
  });
}
