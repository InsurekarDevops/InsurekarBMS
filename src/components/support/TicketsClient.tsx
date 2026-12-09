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

  const summary = useMemo(
    () => ({
      total: tickets.length,
      active: tickets.filter((t) => ["new", "open", "in_progress", "waiting"].includes(t.status))
        .length,
      resolved: tickets.filter((t) => ["resolved", "closed"].includes(t.status)).length,
      breached: tickets.filter((t) => t.slaBreached).length,
    }),
    [tickets],
  );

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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                        <Badge variant="secondary" className="bg-red-100 text-red-700">
                          Breached
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">
                          {t.slaDueAt ? `Due ${fmtDate(t.slaDueAt)}` : "—"}
                        </span>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={showSla ? 7 : 6}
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
