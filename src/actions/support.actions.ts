"use server";

import { revalidatePath } from "next/cache";
import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tasks, tickets } from "@/db/schema";
import { requireSession } from "@/lib/rbac";
import { assertDealAccess } from "@/lib/deal-access";
import { safeActionHandler } from "@/lib/safe-action";
import {
  buildTicketNumber,
  computeSlaDueAt,
  TICKET_DEPARTMENTS,
  TICKET_PRIORITIES,
} from "@/lib/service-desk";
import { getSlaHoursForPriority } from "@/lib/services/ticket-sla.service";
import {
  notifyUserSafe,
  resolveCreatorAndLeadIdsBatch,
} from "@/lib/services/notifications.service";

const TaskDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Validation: Enter a valid date");

const CreateTaskSchema = z
  .object({
    title: z.string().min(2, "Task title is required").max(200),
    description: z.string().max(1000).optional(),
    priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
    startDate: TaskDateSchema,
    dueDate: TaskDateSchema,
    assignedTo: z.string().uuid().optional(),
    dealId: z.string().uuid().optional(),
    clientId: z.string().uuid().optional(),
  })
  .refine((data) => data.startDate <= data.dueDate, {
    message: "Validation: Due date must be on or after the start date.",
    path: ["dueDate"],
  });

const UpdateTaskStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["open", "in_progress", "done", "cancelled"]),
});

const CreateTicketSchema = z.object({
  subject: z.string().min(3, "Subject is required").max(200),
  description: z.string().max(2000).optional(),
  department: z.enum(TICKET_DEPARTMENTS).default("operations"),
  priority: z.enum(TICKET_PRIORITIES).default("medium"),
});

export async function createTaskAction(input: z.infer<typeof CreateTaskSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = CreateTaskSchema.parse(input);

    // A task can point at a deal; do not let a crafted request attach work to
    // (or read back the number of) a deal the caller cannot see.
    if (parsed.dealId) await assertDealAccess(parsed.dealId);

    const [created] = await db
      .insert(tasks)
      .values({
        title: parsed.title,
        description: parsed.description ?? null,
        priority: parsed.priority,
        startDate: parsed.startDate,
        dueDate: parsed.dueDate,
        dealId: parsed.dealId ?? null,
        clientId: parsed.clientId ?? null,
        assignedTo: parsed.assignedTo || session.profileId,
        createdBy: session.profileId,
      })
      .returning({ id: tasks.id });

    const assigneeId = parsed.assignedTo || session.profileId;
    if (assigneeId !== session.profileId) {
      await notifyUserSafe({
        userId: assigneeId,
        type: "task_assigned",
        title: "Task assigned",
        body: parsed.title,
        href: "/tasks",
        entityType: "task",
        entityId: created.id,
        actorId: session.profileId,
      });
    }

    revalidatePath("/tasks");
    return created;
  });
}

export async function updateTaskStatusAction(input: z.infer<typeof UpdateTaskStatusSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = UpdateTaskStatusSchema.parse(input);

    const isPrivileged = session.role === "admin" || session.role === "management";

    const where = isPrivileged
      ? eq(tasks.id, parsed.id)
      : and(
          eq(tasks.id, parsed.id),
          or(eq(tasks.createdBy, session.profileId), eq(tasks.assignedTo, session.profileId)),
        );

    await db
      .update(tasks)
      .set({
        status: parsed.status,
        completedAt: parsed.status === "done" ? new Date() : null,
      })
      .where(where);

    revalidatePath("/tasks");
    return { updated: true };
  });
}

export async function createTicketAction(input: z.infer<typeof CreateTicketSchema>) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const parsed = CreateTicketSchema.parse(input);
    const slaHours = await getSlaHoursForPriority(parsed.priority);

    const [created] = await db
      .insert(tickets)
      .values({
        ticketNumber: buildTicketNumber(),
        subject: parsed.subject,
        description: parsed.description ?? null,
        department: parsed.department,
        priority: parsed.priority,
        status: "new",
        assignedTeamId: session.teamId ?? null,
        slaDueAt: computeSlaDueAt(parsed.priority, new Date(), {
          [parsed.priority]: slaHours,
        }),
        createdBy: session.profileId,
      })
      .returning({ id: tickets.id, ticketNumber: tickets.ticketNumber });

    if (session.teamId) {
      const [recipients] = await resolveCreatorAndLeadIdsBatch([
        { createdBy: session.profileId, teamId: session.teamId },
      ]);
      const leadId = recipients?.find((id) => id !== session.profileId);
      if (leadId) {
        await notifyUserSafe({
          userId: leadId,
          type: "ticket_assigned",
          title: "New ticket in your team",
          body: `${created.ticketNumber} · ${parsed.subject}`,
          href: `/tickets/${created.id}`,
          entityType: "ticket",
          entityId: created.id,
          actorId: session.profileId,
        });
      }
    }

    revalidatePath("/tickets");
    revalidatePath("/tickets/all");
    return created;
  });
}

export async function deleteTaskAction(id: string) {
  return safeActionHandler(async () => {
    const session = await requireSession();
    const taskId = z.string().uuid().parse(id);

    const isPrivileged = session.role === "admin" || session.role === "management";

    const where = isPrivileged
      ? eq(tasks.id, taskId)
      : and(
          eq(tasks.id, taskId),
          or(eq(tasks.createdBy, session.profileId), eq(tasks.assignedTo, session.profileId)),
        );

    const deleted = await db.delete(tasks).where(where).returning({ id: tasks.id });

    if (deleted.length === 0) {
      throw new Error("Forbidden: You can only delete your own tasks.");
    }

    revalidatePath("/tasks");
    return { deleted: true };
  });
}
