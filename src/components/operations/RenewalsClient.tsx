"use client";

import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { fmtDate, fmtPKR } from "@/lib/format";

export interface RenewalRow {
  id: string;
  dealNumber: string;
  policyNumber: string | null;
  clientName: string;
  companyName: string;
  grossPremium: string;
  policyEndDate: string | null;
  dealType: string;
  isWon: boolean;
  isLost: boolean;
}

type RenewalTab = "upcoming" | "due" | "completed" | "expired";

export function RenewalsClient({ rows }: { rows: RenewalRow[] }) {
  const [tab, setTab] = useState<RenewalTab>("upcoming");

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayMs = today.getTime();
  const in60DaysMs = todayMs + 60 * 86400_000;

  const categorized = useMemo(() => {
    const upcoming: RenewalRow[] = [];
    const due: RenewalRow[] = [];
    const completed: RenewalRow[] = [];
    const expired: RenewalRow[] = [];

    for (const r of rows) {
      if (r.isLost) continue;
      if (r.dealType === "renewal" && r.isWon) {
        completed.push(r);
        continue;
      }
      if (!r.policyEndDate) continue;
      const endMs = new Date(r.policyEndDate).setHours(0, 0, 0, 0);
      if (endMs < todayMs) {
        expired.push(r);
      } else if (endMs === todayMs) {
        due.push(r);
      } else if (endMs <= in60DaysMs) {
        upcoming.push(r);
      }
    }

    return { upcoming, due, completed, expired };
  }, [rows, todayMs, in60DaysMs]);

  const activeRows = categorized[tab];

  const getDaysLabel = (endDate: string | null) => {
    if (!endDate) return "—";
    const diffDays = Math.round((new Date(endDate).setHours(0, 0, 0, 0) - todayMs) / 86400_000);
    if (diffDays === 0) return "Due Today";
    if (diffDays > 0) return `${diffDays}d`;
    return `${Math.abs(diffDays)}d ago`;
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Renewals</h1>
          <p className="text-sm text-muted-foreground">
            Track upcoming, due, expired and completed policy renewals.
          </p>
        </div>
        <TableExportButton
          title={`Renewals — ${tab.charAt(0).toUpperCase()}${tab.slice(1)}`}
          filename={`renewals-${tab}`}
          columns={[
            { key: "policy", header: "Policy / Deal #" },
            { key: "client", header: "Client" },
            { key: "company", header: "Company" },
            { key: "premium", header: "Premium (PKR)" },
            { key: "endDate", header: "Policy End" },
            { key: "status", header: "Status" },
          ]}
          rows={activeRows.map((r) => ({
            policy: r.policyNumber || r.dealNumber,
            client: r.clientName,
            company: r.companyName,
            premium: Number(r.grossPremium || 0),
            endDate: r.policyEndDate ?? "—",
            status: tab === "completed" ? "Won" : getDaysLabel(r.policyEndDate),
          }))}
          dateKey="endDate"
        />
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as RenewalTab)}>
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming ({categorized.upcoming.length})</TabsTrigger>
          <TabsTrigger value="due">Due ({categorized.due.length})</TabsTrigger>
          <TabsTrigger value="completed">Completed ({categorized.completed.length})</TabsTrigger>
          <TabsTrigger value="expired">Expired ({categorized.expired.length})</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="font-medium text-left px-4 py-3">Policy / Deal #</th>
                <th className="font-medium text-left px-4 py-3">Client</th>
                <th className="font-medium text-left px-4 py-3">Company</th>
                <th className="font-medium text-right px-4 py-3">Premium</th>
                <th className="font-medium text-left px-4 py-3">End Date</th>
                <th className="font-medium text-left px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {activeRows.map((d) => (
                <tr key={d.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium whitespace-nowrap">
                    {d.policyNumber || d.dealNumber}
                  </td>
                  <td className="px-4 py-3">{d.clientName}</td>
                  <td className="px-4 py-3 text-muted-foreground">{d.companyName}</td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {fmtPKR(Number(d.grossPremium))}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {d.policyEndDate ? fmtDate(d.policyEndDate) : "—"}
                  </td>
                  <td className="px-4 py-3">
                    {tab === "completed" ? (
                      <StatusBadge status="won" />
                    ) : (
                      <span className="inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium bg-sky-50 text-sky-700 border-sky-200 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-400">
                        {getDaysLabel(d.policyEndDate)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {activeRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    No policies in this category.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
