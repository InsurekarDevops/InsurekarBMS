"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Ticket {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string | null;
  department: string;
  priority: string;
  status: string;
  assignedName: string | null;
  creatorName: string | null;
  createdAt: Date;
}

interface TicketsDashboardClientProps {
  initialTickets: Ticket[];
  kpis: {
    total: number;
    open: number;
    inProgress: number;
    waiting: number;
    resolved: number;
    closed: number;
  };
  userRole: string;
}

export function TicketsDashboardClient({
  initialTickets,
  kpis,
  userRole,
}: TicketsDashboardClientProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");

  const filteredTickets = initialTickets.filter((ticket) =>
    ticket.subject.toLowerCase().includes(searchTerm.toLowerCase()) ||
    ticket.ticketNumber.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { label: string; className: string }> = {
      new: { label: "New", className: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400" },
      open: { label: "Open", className: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400" },
      in_progress: {
        label: "In Progress",
        className: "bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400",
      },
      waiting: {
        label: "Waiting",
        className: "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400",
      },
      resolved: {
        label: "Resolved",
        className: "bg-teal-100 text-teal-700 dark:bg-teal-950/40 dark:text-teal-400",
      },
      closed: { label: "Closed", className: "bg-muted text-foreground" },
    };

    const config = variants[status] || variants.new;
    return (
      <Badge variant="secondary" className={config.className}>
        {config.label}
      </Badge>
    );
  };

  const getPriorityBadge = (priority: string) => {
    const variants: Record<string, { label: string; className: string }> = {
      low: { label: "Low", className: "bg-muted text-foreground" },
      medium: { label: "Medium", className: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400" },
      high: { label: "High", className: "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400" },
      urgent: { label: "Urgent", className: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400" },
    };

    const config = variants[priority] || variants.medium;
    return (
      <Badge variant="secondary" className={config.className}>
        {config.label}
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Total Tickets</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.total}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Open</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.open}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">In Progress</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.inProgress}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Waiting</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.waiting}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Resolved</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.resolved}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Closed</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.closed}
          </div>
        </div>
      </div>

      {/* Quick Links */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card
          className="cursor-pointer transition-colors hover:bg-muted/50"
          onClick={() => router.push("/tickets/mine")}
        >
          <CardHeader>
            <CardTitle className="text-base">My Tickets</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Tickets created by you
            </p>
          </CardContent>
        </Card>

        {(userRole === "team_lead" ||
          userRole === "admin" ||
          userRole === "management") && (
          <Card
            className="cursor-pointer transition-colors hover:bg-muted/50"
            onClick={() => router.push("/tickets/team")}
          >
            <CardHeader>
              <CardTitle className="text-base">Team Tickets</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Tickets assigned to your team
              </p>
            </CardContent>
          </Card>
        )}

        {(userRole === "admin" || userRole === "management") && (
          <Card
            className="cursor-pointer transition-colors hover:bg-muted/50"
            onClick={() => router.push("/tickets/all")}
          >
            <CardHeader>
              <CardTitle className="text-base">All Tickets</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Organization-wide ticket view
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Search & Create */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search tickets..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button onClick={() => router.push("/tickets/new")}>
          <Plus className="mr-2 h-4 w-4" />
          New Ticket
        </Button>
      </div>

      {/* Recent Tickets Table */}
      <div className="rounded-lg border">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Ticket #
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Subject
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Priority
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Created
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredTickets.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-sm text-muted-foreground"
                  >
                    No tickets found
                  </td>
                </tr>
              ) : (
                filteredTickets.slice(0, 10).map((ticket) => (
                  <tr
                    key={ticket.id}
                    className="cursor-pointer hover:bg-muted/30"
                    onClick={() => router.push(`/tickets/${ticket.id}`)}
                  >
                    <td className="px-4 py-3 font-mono text-sm font-medium">
                      {ticket.ticketNumber}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{ticket.subject}</div>
                      {ticket.description && (
                        <div className="text-xs text-muted-foreground">
                          {ticket.description.slice(0, 60)}
                          {ticket.description.length > 60 ? "..." : ""}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {getPriorityBadge(ticket.priority)}
                    </td>
                    <td className="px-4 py-3">{getStatusBadge(ticket.status)}</td>
                    <td className="px-4 py-3 text-sm tabular-nums">
                      {format(new Date(ticket.createdAt), "dd MMM yyyy")}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
