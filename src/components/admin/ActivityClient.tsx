"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  SearchableSelect,
  type SearchableOption,
} from "@/components/shared/SearchableSelect";
import { EmptyState } from "@/components/shared/EmptyState";
import { Activity } from "lucide-react";

export interface ActivityLogRow {
  id: string;
  targetUserId: string;
  targetUserName: string;
  changedBy: string | null;
  changedByName: string;
  teamId: string | null;
  teamName: string;
  changeType: string;
  details: unknown;
  createdAt: string;
}

interface ActivityClientProps {
  logs: ActivityLogRow[];
  teams: { id: string; name: string }[];
  users: { id: string; fullName: string; teamId: string | null }[];
}

const PAGE_SIZE = 25;

export function ActivityClient({ logs, teams, users }: ActivityClientProps) {
  const [selectedTeamId, setSelectedTeamId] = React.useState("all");
  const [selectedUserId, setSelectedUserId] = React.useState("all");
  const [page, setPage] = React.useState(1);

  const teamOptions = React.useMemo<SearchableOption[]>(
    () => [
      { value: "all", label: "All Teams" },
      ...teams.map((t) => ({ value: t.id, label: t.name })),
    ],
    [teams],
  );

  const userOptions = React.useMemo<SearchableOption[]>(() => {
    const filteredUsers =
      selectedTeamId === "all"
        ? users
        : users.filter((u) => u.teamId === selectedTeamId);
    return [
      { value: "all", label: "All Users" },
      ...filteredUsers.map((u) => ({ value: u.id, label: u.fullName })),
    ];
  }, [users, selectedTeamId]);

  const filteredLogs = React.useMemo(() => {
    return logs.filter((l) => {
      if (selectedTeamId !== "all" && l.teamId !== selectedTeamId) return false;
      if (
        selectedUserId !== "all" &&
        l.targetUserId !== selectedUserId &&
        l.changedBy !== selectedUserId
      ) {
        return false;
      }
      return true;
    });
  }, [logs, selectedTeamId, selectedUserId]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedLogs = filteredLogs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  React.useEffect(() => {
    setPage(1);
  }, [selectedTeamId, selectedUserId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-56">
          <SearchableSelect
            options={teamOptions}
            value={selectedTeamId}
            onValueChange={(v) => {
              setSelectedTeamId(v);
              setSelectedUserId("all");
            }}
            placeholder="Filter by team..."
          />
        </div>
        <div className="w-60">
          <SearchableSelect
            options={userOptions}
            value={selectedUserId}
            onValueChange={setSelectedUserId}
            placeholder="Filter by user..."
          />
        </div>
        <span className="text-xs text-muted-foreground ml-auto">
          Showing {filteredLogs.length} events (last 30 days retained; older logs
          auto-deleted)
        </span>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Audit Events</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground border-y">
              <tr>
                <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Timestamp</th>
                <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Actor</th>
                <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Target User</th>
                <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Team</th>
                <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Action</th>
                <th className="text-left p-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pagedLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4">
                    <EmptyState
                      icon={Activity}
                      title="No activity logs found"
                      description="No audit events match your current team or user filter."
                      actionLabel={
                        selectedTeamId !== "all" || selectedUserId !== "all"
                          ? "Clear filters"
                          : undefined
                      }
                      onAction={() => {
                        setSelectedTeamId("all");
                        setSelectedUserId("all");
                      }}
                    />
                  </td>
                </tr>
              ) : (
                pagedLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/30">
                    <td className="p-3 whitespace-nowrap tabular-nums text-muted-foreground">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="p-3 font-medium">{log.changedByName}</td>
                    <td className="p-3">{log.targetUserName}</td>
                    <td className="p-3 text-muted-foreground">{log.teamName}</td>
                    <td className="p-3">
                      <Badge variant="outline" className="text-xs">
                        {log.changeType}
                      </Badge>
                    </td>
                    <td className="p-3 text-muted-foreground max-w-xs truncate">
                      {log.details ? JSON.stringify(log.details) : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
