import { asc, desc, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { clients, deals, profiles, tasks } from "@/db/schema";
import { getServerVisibilityScope } from "@/lib/rbac";
import { TasksClient } from "@/components/support/TasksClient";

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const scope = await getServerVisibilityScope();
  const taskWhere = scope.all
    ? undefined
    : or(eq(tasks.createdBy, scope.profileId), eq(tasks.assignedTo, scope.profileId));

  const [rows, clientRows, dealRows, profileRows] = await Promise.all([
    db.select().from(tasks).where(taskWhere).orderBy(desc(tasks.createdAt)).limit(200),
    db
      .select({
        id: clients.id,
        companyName: clients.companyName,
        fullName: clients.fullName,
      })
      .from(clients)
      .where(isNull(clients.deletedAt))
      .orderBy(asc(clients.companyName)),
    db
      .select({ id: deals.id, dealNumber: deals.dealNumber })
      .from(deals)
      .orderBy(desc(deals.createdAt))
      .limit(200),
    db
      .select({
        id: profiles.id,
        fullName: profiles.fullName,
        email: profiles.email,
      })
      .from(profiles)
      .orderBy(asc(profiles.fullName)),
  ]);

  const clientMap = new Map(
    clientRows.map((c) => [c.id, c.companyName || c.fullName || "Unnamed"]),
  );
  const profileMap = new Map(profileRows.map((p) => [p.id, p.fullName || p.email]));

  return (
    <TasksClient
      currentUserId={scope.profileId}
      tasks={rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description ?? null,
        startDate: r.startDate ?? null,
        dueDate: r.dueDate ?? null,
        priority: r.priority,
        status: r.status,
        assignedTo: r.assignedTo ?? null,
        clientName: r.clientId ? (clientMap.get(r.clientId) ?? "—") : "—",
        createdByName: profileMap.get(r.createdBy) ?? "System",
        createdAt: r.createdAt.toISOString(),
      }))}
      dealOptions={dealRows.map((d) => ({
        value: d.id,
        label: d.dealNumber,
      }))}
      clientOptions={clientRows.map((c) => ({
        value: c.id,
        label: c.companyName || c.fullName || "Unnamed Client",
      }))}
    />
  );
}
