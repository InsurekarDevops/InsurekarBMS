"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { upsertUserPermissionAction } from "@/actions/permissions.actions";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmtDate } from "@/lib/format";

const PERMISSION_GROUPS = [
  {
    group: "Dashboard",
    items: [{ key: "dashboard", label: "Dashboard Access" }],
  },
  {
    group: "Accounts",
    items: [
      { key: "accounts.dashboard", label: "Accounts Dashboard" },
      { key: "accounts.receivables", label: "Receivables" },
      { key: "accounts.payables", label: "Payables" },
      { key: "accounts.sales", label: "Sales" },
      { key: "accounts.taxes", label: "Taxes" },
      { key: "accounts.b2b", label: "B2B Commissions" },
      { key: "accounts.installments", label: "Installments" },
    ],
  },
  {
    group: "Operations",
    items: [
      { key: "operations.dashboard", label: "Operations Dashboard" },
      { key: "deals", label: "Deals" },
      { key: "deals.pipeline", label: "Pipeline" },
      { key: "operations.payments", label: "Payments" },
      { key: "accounts.invoices", label: "Invoice Issue" },
      { key: "operations.travel", label: "Travel Posting" },
      { key: "operations.dispatch", label: "Dispatch Record" },
      { key: "tickets", label: "Internal Service Desk / Tickets" },
      { key: "operations.expenses", label: "Expenses" },
      { key: "operations.underwriting", label: "Underwriting" },
    ],
  },
  {
    group: "Clients & Leads",
    items: [
      { key: "clients", label: "Clients" },
      { key: "leads.referral", label: "Referral Leads" },
    ],
  },
  {
    group: "Refunds",
    items: [
      { key: "operations.refunds", label: "Refunds — View" },
      { key: "operations.refunds.edit", label: "Add / Edit / Update Refunds" },
    ],
  },
  {
    group: "HRMS & Employees",
    items: [
      { key: "hrms.asset_requests", label: "Allow Asset Requests" },
      { key: "hrms.expenses", label: "Submit Employee Expenses" },
      { key: "hrms.attendance", label: "Attendance Access" },
      { key: "hrms.payroll", label: "Payroll Management" },
      { key: "hrms.performance", label: "Performance Matrix (KPIs / OKRs)" },
    ],
  },
  {
    group: "Admin",
    items: [
      { key: "admin.teams", label: "Teams" },
      { key: "admin.users", label: "Users & Roles" },
      { key: "admin.assets", label: "Assets" },
      { key: "admin.permissions", label: "Access & Permissions" },
      { key: "admin.master", label: "Master Data" },
      { key: "admin.settings", label: "Settings" },
    ],
  },
];

const LEGACY_MODULES = [
  { key: "module.dashboard", label: "Dashboard" },
  { key: "module.leads", label: "Leads" },
  { key: "module.clients", label: "Clients" },
  { key: "module.deals", label: "Deals" },
  { key: "module.renewals", label: "Renewals" },
  { key: "module.accounts", label: "Accounts" },
  { key: "module.operations", label: "Operations" },
  { key: "module.reports", label: "Reports" },
  { key: "module.admin", label: "Admin" },
  { key: "module.settings", label: "Settings" },
];

const LEVELS = [
  { value: "none", label: "No Access" },
  { value: "view", label: "View Only" },
  { value: "add", label: "Add" },
  { value: "edit", label: "Edit" },
  { value: "full", label: "Full Access" },
] as const;

type PermLevel = (typeof LEVELS)[number]["value"];

interface UserRow {
  id: string;
  fullName: string;
  email: string;
  role: string;
}

interface PermRow {
  id: string;
  userId: string;
  permKey: string;
  level: string;
}

interface AuditRow {
  id: string;
  targetUserId: string;
  changeType: string;
  createdAt: string;
}

export function PermissionsClient({
  actorRole,
  users,
  perms,
  auditRows,
}: {
  actorRole: "admin" | "management" | "team_lead" | "do" | "operation" | "accounts";
  users: UserRow[];
  perms: PermRow[];
  auditRows: AuditRow[];
}) {
  const router = useRouter();
  const [selectedUserId, setSelectedUserId] = useState(users[0]?.id ?? "");
  const [pending, startTransition] = useTransition();

  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedUserId),
    [users, selectedUserId],
  );

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u.fullName || u.email])), [users]);

  // Management may only edit Team Lead / DO rows and never Admin-level keys.
  const canEditSelected =
    Boolean(selectedUser) &&
    (actorRole === "admin" ||
      (actorRole === "management" &&
        (selectedUser?.role === "team_lead" || selectedUser?.role === "do")));
  const canEditKey = (key: string) =>
    actorRole === "admin" || !(key.startsWith("admin.") || key.startsWith("module.admin"));

  const permMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of perms) {
      if (p.userId === selectedUserId) {
        map.set(p.permKey, p.level);
      }
    }
    return map;
  }, [perms, selectedUserId]);

  const setLevel = (permKey: string, level: PermLevel) => {
    if (!selectedUserId) return;
    if (!canEditSelected || !canEditKey(permKey)) {
      toast.error("You cannot change this permission.");
      return;
    }
    startTransition(async () => {
      const res = await upsertUserPermissionAction({
        userId: selectedUserId,
        permKey,
        level,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Permission updated.");
      router.refresh();
    });
  };

  const applyTemplate = (templateName: string, entries: { key: string; level: PermLevel }[]) => {
    if (!selectedUserId) return;
    if (!canEditSelected) {
      toast.error("You cannot change this user's permissions.");
      return;
    }
    startTransition(async () => {
      for (const e of entries) {
        await upsertUserPermissionAction({
          userId: selectedUserId,
          permKey: e.key,
          level: e.level,
        });
      }
      toast.success(`${templateName} template applied.`);
      router.refresh();
    });
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">User Access &amp; Permissions</h1>
        <p className="text-sm text-muted-foreground">
          Management-only control of module access. Enforced in the database, not just the
          interface.
        </p>
      </div>

      <Tabs defaultValue="matrix" className="space-y-4">
        <TabsList>
          <TabsTrigger value="matrix">Permission Matrix</TabsTrigger>
          <TabsTrigger value="modules">Module Access</TabsTrigger>
          <TabsTrigger value="templates">Access Templates</TabsTrigger>
          <TabsTrigger value="audit">Audit Log</TabsTrigger>
        </TabsList>

        <Card>
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="w-full sm:w-80 space-y-1">
              <p className="text-xs font-medium text-muted-foreground">User</p>
              <SearchableSelect
                options={users.map((u) => ({
                  value: u.id,
                  label: u.fullName || u.email,
                  sublabel: u.email,
                }))}
                value={selectedUserId}
                onValueChange={setSelectedUserId}
                placeholder="Select user..."
              />
            </div>
            {selectedUser && (
              <div className="text-xs text-muted-foreground">
                Role: <strong className="text-foreground">{selectedUser.role}</strong>
                {!canEditSelected && (
                  <p className="mt-1 text-amber-600 dark:text-amber-400">
                    Read-only: Management can only change Team Lead and DO permissions.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <TabsContent value="matrix">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Permission Matrix — {selectedUser?.fullName || "Select User"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6 overflow-x-auto">
              {PERMISSION_GROUPS.map((grp) => (
                <div key={grp.group} className="space-y-2">
                  <h3 className="text-sm font-semibold text-foreground">{grp.group}</h3>
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="border-b bg-muted/50 text-xs text-muted-foreground">
                        <th className="text-left py-2 w-1/3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Permission</th>
                        {LEVELS.map((lvl) => (
                          <th key={lvl.value} className="text-center py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            {lvl.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {grp.items.map((item) => {
                        const current = permMap.get(item.key) ?? "none";
                        return (
                          <tr key={item.key} className="border-b last:border-b-0 hover:bg-muted/20">
                            <td className="py-2.5 pr-4">{item.label}</td>
                            {LEVELS.map((lvl) => (
                              <td key={lvl.value} className="py-2.5 text-center">
                                <input
                                  type="radio"
                                  name={`perm-${selectedUserId}-${item.key}`}
                                  checked={current === lvl.value}
                                  disabled={pending || !canEditSelected || !canEditKey(item.key)}
                                  onChange={() => setLevel(item.key, lvl.value)}
                                  className="h-4 w-4 accent-blue-600 cursor-pointer"
                                />
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="modules">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Module Access (legacy) — {selectedUser?.fullName || ""}
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b bg-muted/50 text-xs text-muted-foreground">
                    <th className="text-left py-2 w-1/3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Module</th>
                    {LEVELS.map((lvl) => (
                      <th key={lvl.value} className="text-center py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {lvl.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {LEGACY_MODULES.map((m) => {
                    const current = permMap.get(m.key) ?? "none";
                    return (
                      <tr key={m.key} className="border-b last:border-b-0 hover:bg-muted/20">
                        <td className="py-2.5 pr-4">{m.label}</td>
                        {LEVELS.map((lvl) => (
                          <td key={lvl.value} className="py-2.5 text-center">
                            <input
                              type="radio"
                              name={`mod-${selectedUserId}-${m.key}`}
                              checked={current === lvl.value}
                              disabled={pending || !canEditSelected || !canEditKey(m.key)}
                              onChange={() => setLevel(m.key, lvl.value)}
                              className="h-4 w-4 accent-blue-600 cursor-pointer"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="templates">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Access Templates</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <Button
                variant="outline"
                disabled={pending || !canEditSelected}
                onClick={() =>
                  applyTemplate("Sales DO", [
                    { key: "dashboard", level: "view" },
                    { key: "deals", level: "add" },
                    { key: "clients", level: "add" },
                    { key: "tickets", level: "add" },
                  ])
                }
              >
                Apply Sales DO Template
              </Button>
              <Button
                variant="outline"
                disabled={pending || !canEditSelected}
                onClick={() =>
                  applyTemplate("Team Lead", [
                    { key: "dashboard", level: "full" },
                    { key: "deals", level: "full" },
                    { key: "clients", level: "full" },
                    { key: "leads.referral", level: "edit" },
                    { key: "tickets", level: "edit" },
                  ])
                }
              >
                Apply Team Lead Template
              </Button>
              <Button
                variant="outline"
                disabled={pending || !canEditSelected}
                onClick={() =>
                  applyTemplate("Accounts", [
                    { key: "dashboard", level: "view" },
                    { key: "accounts.dashboard", level: "full" },
                    { key: "accounts.receivables", level: "full" },
                    { key: "accounts.payables", level: "full" },
                    { key: "accounts.invoices", level: "full" },
                    { key: "accounts.b2b", level: "full" },
                  ])
                }
              >
                Apply Accounts Template
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Permission Audit Log</CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date &amp; Time</TableHead>
                    <TableHead>User Affected</TableHead>
                    <TableHead>Change</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditRows
                    .filter((a) => !selectedUserId || a.targetUserId === selectedUserId)
                    .map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="text-muted-foreground whitespace-nowrap">
                          {fmtDate(a.createdAt)}
                        </TableCell>
                        <TableCell className="font-medium">
                          {userMap.get(a.targetUserId) ?? a.targetUserId}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={a.changeType} />
                        </TableCell>
                      </TableRow>
                    ))}
                  {auditRows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
                        No permission changes recorded yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
