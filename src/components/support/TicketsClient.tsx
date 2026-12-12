"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { SearchInput } from "@/components/shared/TableControls";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmtDate } from "@/lib/format";
import { Plus } from "lucide-react";

export interface TicketListItem {
  id: string;
  ticketNumber: string;
  subject: string;
  department: string;
  priority: string;
  status: string;
  slaBreached: boolean;
  slaDueAt: string | null;
  firstResponseAt?: string | null;
  resolvedAt?: string | null;
  resolutionMinutes?: number | null;
  dueDate: string | null;
  assigneeName: string | null;
  createdAt: string;
}

interface TicketsClientProps {
  title: string;
  tickets: TicketListItem[];
  showSla?: boolean;
  showSummary?: boolean;
}

export function TicketsClient({
  title,
  tickets,
  showSla = false,
  showSummary = false,
}: TicketsClientProps) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter(
      (t) => t.ticketNumber.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q),
    );
  }, [tickets, search]);

  const summary = useMemo(() => {
    const resolvedTickets = tickets.filter((t) => t.resolvedAt);
    const resolutionHours = resolvedTickets
      .map((t) => {
        if (t.resolutionMinutes !== null && t.resolutionMinutes !== undefined) {
          return t.resolutionMinutes / 60;
        }
        const created = new Date(t.createdAt).getTime();
        const resolved = t.resolvedAt ? new Date(t.resolvedAt).getTime() : Number.NaN;
        return (resolved - created) / 3_600_000;
      })
      .filter((h) => Number.isFinite(h) && h >= 0);
    const firstResponseHours = tickets
      .filter((t) => t.firstResponseAt)
      .map(
        (t) =>
          (new Date(t.firstResponseAt as string).getTime() - new Date(t.createdAt).getTime()) /
          3_600_000,
      )
      .filter((h) => Number.isFinite(h) && h >= 0);

    return {
      total: tickets.length,
      active: tickets.filter((t) =>
        ["new", "assigned", "in_progress", "on_hold", "reopened"].includes(t.status),
      ).length,
      resolved: tickets.filter((t) => ["resolved", "closed"].includes(t.status)).length,
      breached: tickets.filter((t) => t.slaBreached).length,
      avgResolution:
        resolutionHours.length > 0
          ? resolutionHours.reduce((a, b) => a + b, 0) / resolutionHours.length
          : null,
      avgFirstResponse:
        firstResponseHours.length > 0
          ? firstResponseHours.reduce((a, b) => a + b, 0) / firstResponseHours.length
          : null,
    };
  }, [tickets]);

  const fmtHours = (hours: number | null) => {
    if (hours === null) return "—";
    if (hours < 24) return `${hours.toFixed(1)}h`;
    return `${(hours / 24).toFixed(1)}d`;
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{filtered.length} service desk tickets.</p>
        </div>
        <Button asChild size="sm">
          <Link href="/tickets/new">
            <Plus className="h-4 w-4 mr-1" /> New Ticket
          </Link>
        </Button>
      </div>

      {showSummary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="rounded-lg border bg-card p-4">
            <div className="text-sm text-muted-foreground">Total Tickets</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{summary.total}</div>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <div className="text-sm text-muted-foreground">Active</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{summary.active}</div>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <div className="text-sm text-muted-foreground">Resolved</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{summary.resolved}</div>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <div className="text-sm text-muted-foreground">SLA Breached</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{summary.breached}</div>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <div className="text-sm text-muted-foreground">Avg First Response</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              {fmtHours(summary.avgFirstResponse)}
            </div>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <div className="text-sm text-muted-foreground">Avg Resolution</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
              {fmtHours(summary.avgResolution)}
            </div>
          </div>
        </div>
      )}

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="Search ticket # or subject..."
      />

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Ticket #</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Assignee</TableHead>
                <TableHead>Due Date</TableHead>
                <TableHead>Status</TableHead>
                {showSla && <TableHead>SLA</TableHead>}
                {(showSla || showSummary) && <TableHead>Resolution</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-semibold">{t.ticketNumber}</TableCell>
                  <TableCell className="font-semibold">{t.subject}</TableCell>
                  <TableCell className="capitalize text-muted-foreground">{t.department}</TableCell>
                  <TableCell className="text-muted-foreground">{t.assigneeName ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{fmtDate(t.dueDate)}</TableCell>
                  <TableCell>
                    <StatusBadge status={t.status} />
                  </TableCell>
                  {showSla && (
                    <TableCell>
                      {t.slaBreached ? (
                        <Badge variant="secondary" className="bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400">
                          Breached
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">
                          {t.slaDueAt ? `Due ${fmtDate(t.slaDueAt)}` : "—"}
                        </span>
                      )}
                    </TableCell>
                  )}
                  {(showSla || showSummary) && (
                    <TableCell className="text-muted-foreground tabular-nums">
                      {t.resolutionMinutes !== null && t.resolutionMinutes !== undefined
                        ? fmtHours(t.resolutionMinutes / 60)
                        : t.resolvedAt
                          ? "Resolved"
                          : "Open"}
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={6 + (showSla ? 1 : 0) + (showSla || showSummary ? 1 : 0)}
                    className="text-center py-10 text-muted-foreground"
                  >
                    No tickets found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
