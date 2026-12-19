"use client";

import { useMemo, useState } from "react";
import { ArrowDownUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { SearchInput } from "@/components/shared/TableControls";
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
  insuranceCompanyId: string | null;
  assignedDoId: string | null;
}

type RenewalTab = "upcoming" | "due" | "completed" | "expired";

interface RenewalsClientProps {
  rows: RenewalRow[];
  companyOptions: SearchableOption[];
  ownerOptions: SearchableOption[];
  showOwnerFilter: boolean;
}

export function RenewalsClient({
  rows,
  companyOptions,
  ownerOptions,
  showOwnerFilter,
}: RenewalsClientProps) {
  const [tab, setTab] = useState<RenewalTab>("upcoming");
  const [search, setSearch] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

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

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = activeRows.filter((row) => {
      if (companyId && row.insuranceCompanyId !== companyId) return false;
      if (ownerId && row.assignedDoId !== ownerId) return false;
      if (from && (!row.policyEndDate || row.policyEndDate < from)) return false;
      if (to && (!row.policyEndDate || row.policyEndDate > to)) return false;
      if (!term) return true;
      return (
        row.dealNumber.toLowerCase().includes(term) ||
        (row.policyNumber ?? "").toLowerCase().includes(term) ||
        row.clientName.toLowerCase().includes(term) ||
        row.companyName.toLowerCase().includes(term)
      );
    });

    return [...filtered].sort((a, b) => {
      const aDate = a.policyEndDate ?? "";
      const bDate = b.policyEndDate ?? "";
      return sortDir === "asc" ? aDate.localeCompare(bDate) : bDate.localeCompare(aDate);
    });
  }, [activeRows, companyId, ownerId, from, to, search, sortDir]);

  const getDaysLabel = (endDate: string | null) => {
    if (!endDate) return "—";
    const diffDays = Math.round((new Date(endDate).setHours(0, 0, 0, 0) - todayMs) / 86400_000);
    if (diffDays === 0) return "Due Today";
    if (diffDays > 0) return `${diffDays}d`;
    return `${Math.abs(diffDays)}d ago`;
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Renewals</h1>
          <p className="text-sm text-muted-foreground">
            Track upcoming, due, expired and completed policy renewals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSortDir((prev) => (prev === "asc" ? "desc" : "asc"))}
            title="Toggle policy end date order"
          >
            <ArrowDownUp className="mr-1.5 h-3.5 w-3.5" />
            End date {sortDir === "asc" ? "↑" : "↓"}
          </Button>
          <TableExportButton
            title={`Renewals — ${tab.charAt(0).toUpperCase()}${tab.slice(1)}`}
            filename={`renewals-${tab}`}
            columns={[
              { key: "dealNumber", header: "Deal #", width: 16 },
              { key: "policyNumber", header: "Policy #", width: 20 },
              { key: "dealType", header: "Deal Type", width: 14 },
              { key: "client", header: "Client", width: 24 },
              { key: "company", header: "Insurance Company", width: 24 },
              { key: "premium", header: "Gross Premium (PKR)", width: 18 },
              { key: "endDate", header: "Policy End Date", width: 16 },
              { key: "status", header: "Status", width: 16 },
            ]}
            rows={filteredRows.map((r) => ({
              dealNumber: r.dealNumber,
              policyNumber: r.policyNumber || "—",
              dealType: r.dealType === "renewal" ? "Renewal" : "Fresh",
              client: r.clientName,
              company: r.companyName,
              premium: Number(r.grossPremium || 0),
              endDate: r.policyEndDate ?? "—",
              status: tab === "completed" ? "Won" : getDaysLabel(r.policyEndDate),
            }))}
            dateKey="endDate"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search policy, deal, client or company..."
        />
        <SearchableSelect
          options={companyOptions}
          value={companyId}
          onValueChange={setCompanyId}
          placeholder="All insurance companies"
          searchPlaceholder="Search companies..."
        />
        {showOwnerFilter ? (
          <SearchableSelect
            options={ownerOptions}
            value={ownerId}
            onValueChange={setOwnerId}
            placeholder="All owners (DO)"
            searchPlaceholder="Search DOs..."
          />
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            aria-label="Policy end date from"
            className="min-w-0 flex-1"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            aria-label="Policy end date to"
            className="min-w-0 flex-1"
          />
        </div>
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
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Policy / Deal #</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Client</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Company</th>
                <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Premium</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">End Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredRows.map((d) => (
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
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    No policies match this view.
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
