"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SearchableSelect,
  type SearchableOption,
} from "@/components/shared/SearchableSelect";
import { SearchableMultiSelect } from "@/components/shared/SearchableMultiSelect";
import { sendManualNotificationAction } from "@/actions/notifications.actions";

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
  module: string;
  action: string;
  previousValue: string | null;
  newValue: string | null;
  createdAt: string;
}

interface ActivityUser {
  id: string;
  fullName: string;
  email: string;
  teamId: string | null;
  role: string | null;
}

interface ActivityClientProps {
  logs: ActivityLogRow[];
  teams: { id: string; name: string }[];
  users: ActivityUser[];
  dealOptions: SearchableOption[];
  clientOptions: SearchableOption[];
  taskOptions: SearchableOption[];
}

const PAGE_SIZE = 25;

const ROLE_OPTIONS: SearchableOption[] = [
  { value: "admin", label: "Admin" },
  { value: "management", label: "Management" },
  { value: "team_lead", label: "Team Lead" },
  { value: "do", label: "DO" },
  { value: "operation", label: "Operation" },
  { value: "accounts", label: "Accounts" },
];

const ROLE_LABELS: Record<string, string> = Object.fromEntries(
  ROLE_OPTIONS.map((option) => [option.value, option.label]),
);

function shortValue(value: string | null): string {
  if (!value) return "—";
  return value.length > 160 ? `${value.slice(0, 160)}…` : value;
}

export function ActivityClient({
  logs,
  teams,
  users,
  dealOptions,
  clientOptions,
  taskOptions,
}: ActivityClientProps) {
  const [selectedTeamId, setSelectedTeamId] = React.useState("all");
  const [selectedUserId, setSelectedUserId] = React.useState("all");
  const [selectedModule, setSelectedModule] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [sendOpen, setSendOpen] = React.useState(false);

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

  const moduleOptions = React.useMemo<SearchableOption[]>(() => {
    const modules = Array.from(new Set(logs.map((log) => log.module).filter(Boolean))).sort();
    return [
      { value: "all", label: "All Modules" },
      ...modules.map((module) => ({ value: module, label: module })),
    ];
  }, [logs]);

  const filteredLogs = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (selectedModule !== "all" && log.module !== selectedModule) return false;
      if (selectedTeamId !== "all" && log.teamId !== selectedTeamId) return false;
      if (
        selectedUserId !== "all" &&
        log.targetUserId !== selectedUserId &&
        log.changedBy !== selectedUserId
      ) {
        return false;
      }
      if (needle) {
        const haystack = [
          log.changedByName,
          log.targetUserName,
          log.module,
          log.action,
          log.previousValue ?? "",
          log.newValue ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [logs, query, selectedModule, selectedTeamId, selectedUserId]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedLogs = filteredLogs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  React.useEffect(() => {
    setPage(1);
  }, [query, selectedModule, selectedTeamId, selectedUserId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="Search user or action..."
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="max-w-sm h-9"
        />
        <div className="w-44">
          <SearchableSelect
            options={moduleOptions}
            value={selectedModule}
            onValueChange={setSelectedModule}
            placeholder="All modules"
          />
        </div>
        <div className="w-44">
          <SearchableSelect
            options={teamOptions}
            value={selectedTeamId}
            onValueChange={(value) => {
              setSelectedTeamId(value);
              setSelectedUserId("all");
            }}
            placeholder="Filter by team..."
          />
        </div>
        <div className="w-48">
          <SearchableSelect
            options={userOptions}
            value={selectedUserId}
            onValueChange={setSelectedUserId}
            placeholder="Filter by user..."
          />
        </div>
        <Button className="ml-auto" onClick={() => setSendOpen(true)}>
          <Send className="mr-1.5 h-4 w-4" />
          Send Notification
        </Button>
      </div>

      <div className="text-xs text-muted-foreground">
        Showing {filteredLogs.length} events (last 30 days retained; older logs auto-deleted)
      </div>

      <div className="border rounded-md overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-2">Date &amp; Time</th>
              <th className="p-2">User</th>
              <th className="p-2">Module</th>
              <th className="p-2">Action</th>
              <th className="p-2">Previous</th>
              <th className="p-2">New</th>
            </tr>
          </thead>
          <tbody>
            {pagedLogs.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted-foreground">
                  No activity recorded.
                </td>
              </tr>
            ) : (
              pagedLogs.map((log) => (
                <tr key={log.id} className="border-t align-top hover:bg-muted/30">
                  <td className="p-2 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString("en-PK")}
                  </td>
                  <td className="p-2 whitespace-nowrap">{log.changedByName}</td>
                  <td className="p-2">{log.module}</td>
                  <td className="p-2">{log.action}</td>
                  <td className="p-2 text-xs text-muted-foreground font-mono break-all max-w-xs">
                    {shortValue(log.previousValue)}
                  </td>
                  <td className="p-2 text-xs text-muted-foreground font-mono break-all max-w-xs">
                    {shortValue(log.newValue)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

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

      <SendNotificationDialog
        open={sendOpen}
        onOpenChange={setSendOpen}
        users={users}
        dealOptions={dealOptions}
        clientOptions={clientOptions}
        taskOptions={taskOptions}
      />
    </div>
  );
}

type Audience = "users" | "roles" | "all";
type LinkType = "none" | "deal" | "client" | "task";

function SendNotificationDialog({
  open,
  onOpenChange,
  users,
  dealOptions,
  clientOptions,
  taskOptions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  users: ActivityUser[];
  dealOptions: SearchableOption[];
  clientOptions: SearchableOption[];
  taskOptions: SearchableOption[];
}) {
  const router = useRouter();
  const [audience, setAudience] = React.useState<Audience>("users");
  const [userIds, setUserIds] = React.useState<string[]>([]);
  const [roles, setRoles] = React.useState<string[]>([]);
  const [title, setTitle] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [linkType, setLinkType] = React.useState<LinkType>("none");
  const [linkId, setLinkId] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const userSelectOptions = React.useMemo<SearchableOption[]>(
    () =>
      users.map((user) => ({
        value: user.id,
        label: user.fullName,
        sublabel: [user.email, user.role ? ROLE_LABELS[user.role] ?? user.role : null]
          .filter(Boolean)
          .join(" · "),
      })),
    [users],
  );

  const linkOptions = React.useMemo<SearchableOption[]>(() => {
    if (linkType === "deal") return dealOptions;
    if (linkType === "client") return clientOptions;
    if (linkType === "task") return taskOptions;
    return [];
  }, [linkType, dealOptions, clientOptions, taskOptions]);

  const resetForm = React.useCallback(() => {
    setAudience("users");
    setUserIds([]);
    setRoles([]);
    setTitle("");
    setMessage("");
    setLinkType("none");
    setLinkId("");
  }, []);

  const handleOpenChange = (next: boolean) => {
    if (!next) resetForm();
    onOpenChange(next);
  };

  const send = async () => {
    if (!title.trim()) {
      toast.error("Notification title is required");
      return;
    }
    if (audience === "users" && userIds.length === 0) {
      toast.error("Select at least one user");
      return;
    }
    if (audience === "roles" && roles.length === 0) {
      toast.error("Select at least one role");
      return;
    }
    if (linkType !== "none" && !linkId) {
      toast.error("Select the linked record");
      return;
    }

    setBusy(true);
    const res = await sendManualNotificationAction({
      audience,
      userIds: audience === "users" ? userIds : undefined,
      roles: audience === "roles" ? roles : undefined,
      title: title.trim(),
      message: message.trim(),
      linkType,
      linkId: linkType === "none" ? null : linkId,
    });
    setBusy(false);

    if (res.error || !res.data) {
      toast.error(res.error ?? "Could not send notification");
      return;
    }

    toast.success(
      `Notification sent to ${res.data.sent} user${res.data.sent === 1 ? "" : "s"}`,
    );
    resetForm();
    onOpenChange(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Send Notification</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Send to</label>
            <Select
              value={audience}
              onValueChange={(value) => setAudience(value as Audience)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="users">Specific users</SelectItem>
                <SelectItem value="roles">Roles</SelectItem>
                <SelectItem value="all">All users</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {audience === "users" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm font-medium">
                <span>Users ({userIds.length})</span>
                {userIds.length > 0 && (
                  <button
                    type="button"
                    className="text-xs text-primary"
                    onClick={() => setUserIds([])}
                  >
                    Clear
                  </button>
                )}
              </div>
              <SearchableMultiSelect
                options={userSelectOptions}
                values={userIds}
                onValuesChange={setUserIds}
                placeholder="Search and select users..."
                searchPlaceholder="Search users..."
                emptyText="No users found."
                alwaysSearchable
              />
            </div>
          )}

          {audience === "roles" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm font-medium">
                <span>Roles ({roles.length})</span>
                {roles.length > 0 && (
                  <button
                    type="button"
                    className="text-xs text-primary"
                    onClick={() => setRoles([])}
                  >
                    Clear
                  </button>
                )}
              </div>
              <SearchableMultiSelect
                options={ROLE_OPTIONS}
                values={roles}
                onValuesChange={setRoles}
                placeholder="Select roles..."
                searchPlaceholder="Search roles..."
                emptyText="No roles found."
              />
            </div>
          )}

          {audience === "all" && (
            <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              All users will receive this notification.
            </p>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Notification title</label>
            <Input
              placeholder="Notification title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Message</label>
            <Textarea
              placeholder="Message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              maxLength={2000}
              rows={3}
            />
          </div>

          <div className="flex gap-2">
            <Select
              value={linkType}
              onValueChange={(value) => {
                setLinkType(value as LinkType);
                setLinkId("");
              }}
            >
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No link</SelectItem>
                <SelectItem value="deal">Deal</SelectItem>
                <SelectItem value="client">Client</SelectItem>
                <SelectItem value="task">Task</SelectItem>
              </SelectContent>
            </Select>
            {linkType !== "none" && (
              <div className="flex-1">
                <SearchableSelect
                  options={linkOptions}
                  value={linkId}
                  onValueChange={setLinkId}
                  placeholder="Select..."
                  searchPlaceholder={`Search ${linkType}s...`}
                  emptyText={`No ${linkType}s found.`}
                />
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button type="button" onClick={() => void send()} disabled={busy}>
            <Send className="mr-1.5 h-4 w-4" />
            {busy ? "Sending..." : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
