import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  permissionAuditLog,
  profiles,
  tasks,
  tickets,
  userPermissions,
  userRoles,
} from "@/db/schema";
import type { ServerVisibilityScope } from "@/lib/rbac";

export async function getTasksList(scope: ServerVisibilityScope) {
  const where = scope.all
    ? undefined
    : or(eq(tasks.createdBy, scope.profileId), eq(tasks.assignedTo, scope.profileId));

  return db
    .select({
      id: tasks.id,
      title: tasks.title,
      priority: tasks.priority,
      status: tasks.status,
      dueDate: tasks.dueDate,
      assigneeName: profiles.fullName,
      createdAt: tasks.createdAt,
    })
    .from(tasks)
    .leftJoin(profiles, eq(tasks.assignedTo, profiles.id))
    .where(where)
    .orderBy(desc(tasks.createdAt))
    .limit(100);
}

export async function getTicketsList(scope: ServerVisibilityScope, section?: string) {
  const active = isNull(tickets.deletedAt);
  const ledTeamIds =
    scope.ledTeamIds.length > 0 ? scope.ledTeamIds : scope.teamId ? [scope.teamId] : [];

  const scopeWhere = scope.all
    ? undefined
    : scope.role === "team_lead" && ledTeamIds.length > 0
      ? or(
          inArray(tickets.assignedTeamId, ledTeamIds),
          eq(tickets.assignedTo, scope.profileId),
          eq(tickets.createdBy, scope.profileId),
        )
      : or(eq(tickets.assignedTo, scope.profileId), eq(tickets.createdBy, scope.profileId));

  const scoped = scopeWhere ? and(active, scopeWhere) : active;

  const sectionWhere =
    section === "mine"
      ? and(active, eq(tickets.assignedTo, scope.profileId))
      : section === "sla"
        ? and(
            scoped,
            isNotNull(tickets.slaDueAt),
            notInArray(tickets.status, ["resolved", "closed"]),
          )
        : scoped;

  return db
    .select({
      id: tickets.id,
      ticketNumber: tickets.ticketNumber,
      subject: tickets.subject,
      department: tickets.department,
      priority: tickets.priority,
      status: tickets.status,
      slaBreached: sql<boolean>`(
        ${tickets.slaDueAt} IS NOT NULL
        AND ${tickets.slaDueAt} < now()
        AND ${tickets.status} NOT IN ('resolved', 'closed')
      )`,
      slaDueAt: tickets.slaDueAt,
      firstResponseAt: tickets.firstResponseAt,
      resolvedAt: tickets.resolvedAt,
      resolutionMinutes: tickets.resolutionMinutes,
      dueDate: tickets.dueDate,
      assigneeName: profiles.fullName,
      createdAt: tickets.createdAt,
    })
    .from(tickets)
    .leftJoin(profiles, eq(tickets.assignedTo, profiles.id))
    .where(sectionWhere)
    .orderBy(section === "sla" ? asc(tickets.slaDueAt) : desc(tickets.createdAt))
    .limit(100);
}

export async function getPermissionsOverview() {
  const cutoff = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
  await db
    .delete(permissionAuditLog)
    .where(lt(permissionAuditLog.createdAt, cutoff))
    .catch(() => {});

  const [rawUsers, perms, auditRows] = await Promise.all([
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
        role: userRoles.role,
      })
      .from(profiles)
      .leftJoin(userRoles, eq(profiles.id, userRoles.userId))
      .orderBy(profiles.fullName),
    db
      .select({
        id: userPermissions.id,
        userId: userPermissions.userId,
        permKey: userPermissions.permKey,
        level: userPermissions.level,
      })
      .from(userPermissions)
      .orderBy(userPermissions.permKey)
      .catch(() => []),
    db
      .select({
        id: permissionAuditLog.id,
        targetUserId: permissionAuditLog.targetUserId,
        changeType: permissionAuditLog.changeType,
        createdAt: permissionAuditLog.createdAt,
      })
      .from(permissionAuditLog)
      .orderBy(desc(permissionAuditLog.createdAt))
      .limit(200)
      .catch(() => []),
  ]);

  const users = rawUsers.map((u) => ({
    ...u,
    role: u.role ?? "do",
  }));

  return { users, perms, auditRows };
}
