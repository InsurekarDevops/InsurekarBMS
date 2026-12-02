"use client";

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { updateTicketStatusAction } from "@/actions/tickets.actions";

interface TicketDetailClientProps {
  ticket: {
    id: string;
    ticketNumber: string;
    subject: string;
    description: string | null;
    department: string;
    priority: string;
    status: string;
    createdAt: Date;
  };
}

export function TicketDetailClient({ ticket }: TicketDetailClientProps) {
  const [status, setStatus] = useState(ticket.status);
  const [isPending, startTransition] = useTransition();

  const handleStatusChange = (newStatus: string) => {
    startTransition(async () => {
      try {
        const result = await updateTicketStatusAction({
          ticketId: ticket.id,
          status: newStatus as any,
        });

        if (result.error) {
          throw new Error(result.error);
        }

        setStatus(newStatus);
        toast.success("Status updated successfully");
      } catch (error: any) {
        toast.error(error.message || "Failed to update status");
      }
    });
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { label: string; className: string }> = {
      new: { label: "New", className: "bg-blue-100 text-blue-700" },
      open: { label: "Open", className: "bg-amber-100 text-amber-700" },
      in_progress: {
        label: "In Progress",
        className: "bg-purple-100 text-purple-700",
      },
      waiting: {
        label: "Waiting",
        className: "bg-orange-100 text-orange-700",
      },
      resolved: {
        label: "Resolved",
        className: "bg-teal-100 text-teal-700",
      },
      closed: { label: "Closed", className: "bg-slate-100 text-slate-700" },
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
      low: { label: "Low", className: "bg-slate-100 text-slate-700" },
      medium: { label: "Medium", className: "bg-blue-100 text-blue-700" },
      high: { label: "High", className: "bg-orange-100 text-orange-700" },
      urgent: { label: "Urgent", className: "bg-red-100 text-red-700" },
    };

    const config = variants[priority] || variants.medium;
    return (
      <Badge variant="secondary" className={config.className}>
        {config.label}
      </Badge>
    );
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Main Details */}
      <div className="lg:col-span-2 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ticket Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-sm text-muted-foreground">Ticket #</div>
                <div className="mt-1 font-mono text-sm font-medium">
                  {ticket.ticketNumber}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Created</div>
                <div className="mt-1 text-sm tabular-nums">
                  {format(new Date(ticket.createdAt), "dd MMM yyyy HH:mm")}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Department</div>
                <div className="mt-1 text-sm font-medium">
                  {ticket.department}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Priority</div>
                <div className="mt-1">{getPriorityBadge(ticket.priority)}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Status</div>
                <div className="mt-1">{getStatusBadge(status)}</div>
              </div>
            </div>

            <div className="pt-4 border-t">
              <div className="text-sm text-muted-foreground mb-2">Subject</div>
              <div className="font-medium">{ticket.subject}</div>
            </div>

            {ticket.description && (
              <div className="pt-4 border-t">
                <div className="text-sm text-muted-foreground mb-2">
                  Description
                </div>
                <div className="text-sm whitespace-pre-wrap">
                  {ticket.description}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Sidebar: Status Updates */}
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Update Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Select value={status} onValueChange={handleStatusChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="waiting">Waiting</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
              </SelectContent>
            </Select>
            {isPending && (
              <p className="text-xs text-muted-foreground">Updating...</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Conversation</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Conversation thread would appear here in full implementation.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
