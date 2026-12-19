"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Plus, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

interface Ticket {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string | null;
  category: string | null;
  department: string;
  priority: string;
  status: string;
  assignedName: string | null;
  creatorName: string | null;
  createdAt: Date;
}

interface TicketsListClientProps {
  initialTickets: Ticket[];
  view: "mine" | "team" | "all";
}

export function TicketsListClient({ initialTickets, view }: TicketsListClientProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");

  const filteredTickets = initialTickets.filter((ticket) => {
    const matchesSearch =
      ticket.subject.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ticket.ticketNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ticket.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (ticket.category ?? "").toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === "all" || ticket.status === statusFilter;
    const matchesPriority = priorityFilter === "all" || ticket.priority === priorityFilter;

    return matchesSearch && matchesStatus && matchesPriority;
  });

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
      {/* Filters & Create */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search tickets..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="new">New</SelectItem>
            <SelectItem value="assigned">Assigned</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="on_hold">On Hold</SelectItem>
            <SelectItem value="resolved">Resolved</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
            <SelectItem value="reopened">Reopened</SelectItem>
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Priorities</SelectItem>
            <SelectItem value="low">Low</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
          </SelectContent>
        </Select>
        <TableExportButton
          title="Support Tickets"
          filename="tickets-export"
          dateKey="createdAt"
          columns={[
            { header: "Ticket #", key: "ticketNumber", width: 16 },
            { header: "Subject", key: "subject", width: 30 },
            { header: "Department", key: "department", width: 18 },
            { header: "Category", key: "category", width: 16 },
            { header: "Priority", key: "priority", width: 12 },
            { header: "Status", key: "status", width: 14 },
            { header: "Description", key: "description", width: 36 },
            { header: "Created", key: "createdAt", width: 14 },
          ]}
          rows={filteredTickets.map((t) => ({
            ticketNumber: t.ticketNumber,
            subject: t.subject,
            department: t.department || "—",
            category: t.category ?? "—",
            priority: t.priority,
            status: t.status,
            description: t.description ?? "—",
            createdAt: String(t.createdAt).slice(0, 10),
          }))}
        />
        <Button onClick={() => router.push("/tickets/new")}>
          <Plus className="mr-2 h-4 w-4" />
          New Ticket
        </Button>
      </div>

      {/* Tickets Table */}
      <div className="rounded-lg border">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ticket #</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Subject</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Department</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Category</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Priority</th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                {view !== "mine" && (
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Created By</th>
                )}
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredTickets.length === 0 ? (
                <tr>
                  <td
                    colSpan={view !== "mine" ? 8 : 7}
                    className="px-4 py-8 text-center text-sm text-muted-foreground"
                  >
                    No tickets found
                  </td>
                </tr>
              ) : (
                filteredTickets.map((ticket) => (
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
                    <td className="px-4 py-3 text-sm capitalize">
                      {ticket.department.replace("_", " ")}
                    </td>
                    <td className="px-4 py-3 text-sm">{ticket.category || "—"}</td>
                    <td className="px-4 py-3">{getPriorityBadge(ticket.priority)}</td>
                    <td className="px-4 py-3">{getStatusBadge(ticket.status)}</td>
                    {view !== "mine" && (
                      <td className="px-4 py-3 text-sm">{ticket.creatorName || "—"}</td>
                    )}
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
