"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { softDeleteDealsAction } from "@/actions/deals.actions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { TableExportButton } from "@/components/shared/TableExportButton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { fmtDate, fmtPKR } from "@/lib/format";
import {
  hasDealFilters,
  nextListHref,
  type DealListFilters,
} from "@/lib/table-filters";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { StatusBadge } from "@/components/shared/StatusBadge";
import {
  BulkActionBar,
  SearchInput,
  SortableHead,
  type SortDirection,
} from "@/components/shared/TableControls";
import { Download, Eye, Plus } from "lucide-react";

import { todayInKarachi } from "@/lib/notifications";
import { FULL_DEAL_EXPORT_COLUMNS, mapDealToFullExportRow } from "@/lib/full-deal-export";
export interface DealListItem {
  rowKey?: string;
  id: string;
  dealNumber: string;
  subLeadLabel?: string | null;
  subLeadMonth?: string | null;
  dealType: string;
  policyMode?: string | null;
  policyType?: string | null;
  policyNumber?: string | null;
  coverNoteNumber?: string | null;
  clientId: string | null;
  clientName: string;
  stageId: string | null;
  stageName: string;
  sourceName?: string | null;
  companyId: string | null;
  companyName: string;
  insuranceTypeId: string | null;
  insuranceTypeName: string;
  assignedDoId: string | null;
  doName: string;
  teamName?: string | null;
  city?: string | null;
  dealDate?: string | null;
  wonDate?: string | null;
  policyStartDate?: string | null;
  policyEndDate?: string | null;
  renewalDate?: string | null;
  grossPremium: string;
  netPremium?: string | null;
  underwrittenPremium?: string | null;
  loading?: string | null;
  basePercentage?: string | null;
  taggedPremiumPercentage?: string | null;
  taggedPremium: string | null;
  commissionPercentage?: string | null;
  commissionBeforeTax?: string | null;
  commissionTax?: string | null;
  commissionAfterTax?: string | null;
  marketingBudgetPercentage?: string | null;
  marketingBeforeTax?: string | null;
  marketingTax?: string | null;
  marketingAfterTax?: string | null;
  b2bCommissionType?: string | null;
  b2bCommission?: string | null;
  b2bTakerName?: string | null;
  totalIncome?: string | null;
  incomePercentage?: string | null;
  paymentDestination?: string | null;
  paymentSchedule?: string | null;
  paymentMode?: string | null;
  paymentReceiveDate?: string | null;
  transactionReference?: string | null;
  paymentRemarks?: string | null;
  lostReason?: string | null;
  notes?: string | null;
  createdAt: string;
}

type SortKey = "clientName" | "grossPremium" | "taggedPremium" | "createdAt";

interface DealsClientProps {
  deals: DealListItem[];
  /** Rows matching the current filters across the whole scope (not this page). */
  totalCount?: number;
  /** Current toolbar state, parsed from the URL by the server component. */
  initialFilters?: DealListFilters;
  sort?: SortKey;
  direction?: SortDirection;
  /** Server-rendered pagination footer (page links + rows-per-page). */
  pagination?: React.ReactNode;
  clientOptions: SearchableOption[];
  companyOptions: SearchableOption[];
  productOptions: SearchableOption[];
  stageOptions: SearchableOption[];
  doOptions: SearchableOption[];
}

export function DealsClient({
  deals,
  totalCount,
  initialFilters,
  sort = "createdAt",
  direction = "desc",
  clientOptions,
  companyOptions,
  productOptions,
  stageOptions,
  doOptions,
  pagination,
}: DealsClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isFiltering, startFilterTransition] = useTransition();
  const [deleteTargets, setDeleteTargets] = useState<DealListItem[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const filters: DealListFilters =
    initialFilters ?? {
      q: "",
      clientId: "",
      companyId: "",
      stageId: "",
      doId: "",
      insuranceTypeId: "",
      month: "",
    };

  // Search is typed locally and pushed to the URL once the user pauses, so the
  // database is queried for every page, not just the rows already on screen.
  const [search, setSearch] = useState(filters.q);
  // Value of the query we pushed ourselves, so a landing round-trip can never
  // overwrite characters typed after the debounce fired.
  const pendingQuery = useRef<string | null>(null);
  useEffect(() => {
    if (search === filters.q) return;
    const timer = setTimeout(() => {
      const next = search.trim();
      pendingQuery.current = next;
      startFilterTransition(() => {
        router.push(
          nextListHref(
            pathname,
            new URLSearchParams(searchParams.toString()),
            { q: next },
            { q: "" },
          ),
          { scroll: false },
        );
      });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // Adopt URL changes from back/forward or a cleared search, but keep whatever
  // is currently typed when the arriving value is simply our own push.
  useEffect(() => {
    const pending = pendingQuery.current;
    pendingQuery.current = null;
    if (pending !== null && filters.q === pending) return;
    setSearch(filters.q);
  }, [filters.q]);

  const setFilter = (key: string, value: string, fallback = "") => {
    startFilterTransition(() => {
      router.push(
        nextListHref(
          pathname,
          new URLSearchParams(searchParams.toString()),
          { [key]: value },
          { [key]: fallback },
        ),
        { scroll: false },
      );
    });
  };

  // Selection is page-scoped, so it must not survive a filter/sort change.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [filters.q, filters.clientId, filters.companyId, filters.stageId, filters.doId, filters.insuranceTypeId, filters.month, sort, direction]);

  const sortKey = sort;
  const sortDir = direction;
  const clientId = filters.clientId || "all";
  const companyId = filters.companyId || "all";
  const stageId = filters.stageId || "all";
  const doId = filters.doId || "all";
  const productId = filters.insuranceTypeId || "all";
  const monthFilter = filters.month;

  const toggleSort = (key: SortKey) => {
    const nextDir: SortDirection =
      sort === key ? (direction === "asc" ? "desc" : "asc") : key === "clientName" ? "asc" : "desc";
    startFilterTransition(() => {
      router.push(
        nextListHref(
          pathname,
          new URLSearchParams(searchParams.toString()),
          { sort: key, dir: nextDir },
          { sort: "createdAt", dir: "desc" },
        ),
        { scroll: false },
      );
    });
  };

  const filtered = deals;

  const allVisibleSelected = filtered.length > 0 && filtered.every((d) => selectedIds.has(d.id));

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((d) => d.id)));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportSelected = () => {
    const rows = filtered.filter((d) => selectedIds.has(d.id)).map(mapDealToFullExportRow);
    const header = FULL_DEAL_EXPORT_COLUMNS.map((c) => `"${c.header.replace(/"/g, '""')}"`);
    const csv = [
      header.join(","),
      ...rows.map((r) =>
        FULL_DEAL_EXPORT_COLUMNS.map((c) => {
          const val = r[c.key];
          if (typeof val === "number") return String(val);
          return `"${String(val ?? "").replace(/"/g, '""')}"`;
        }).join(","),
      ),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `insurekar-deals-${todayInKarachi()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <TooltipProvider delayDuration={150}>
      <div className="px-5 py-4 w-full min-w-0 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Deals</h1>
            <p className="text-sm text-muted-foreground">
              {hasDealFilters(filters)
                ? `${totalCount ?? deals.length} deals match your filters.`
                : `${totalCount ?? deals.length} deals in your scope.`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <TableExportButton
              title="Deals"
              filename="deals-export"
              dateKey="createdAt"
              columns={FULL_DEAL_EXPORT_COLUMNS}
              rows={filtered.map(mapDealToFullExportRow)}
            />
            <Link href="/deals/new">
              <Button size="sm">
                <Plus className="w-4 h-4 mr-1.5" /> New Deal
              </Button>
            </Link>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search deal #, client name, or insurer..."
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 flex-1">
            <SearchableSelect
              options={[{ value: "all", label: "All Clients" }, ...clientOptions]}
              value={clientId}
              onValueChange={(v) => setFilter("client", v === "all" ? "" : v)}
              placeholder="Filter by Client"
              searchPlaceholder="Search client..."
            />
            <SearchableSelect
              options={[{ value: "all", label: "All Products" }, ...productOptions]}
              value={productId}
              onValueChange={(v) => setFilter("product", v === "all" ? "" : v)}
              placeholder="Filter by Product"
              searchPlaceholder="Search product..."
            />
            <SearchableSelect
              options={[{ value: "all", label: "All Insurers" }, ...companyOptions]}
              value={companyId}
              onValueChange={(v) => setFilter("company", v === "all" ? "" : v)}
              placeholder="Filter by Insurer"
              searchPlaceholder="Search insurer..."
            />
            <SearchableSelect
              options={[{ value: "all", label: "All Stages" }, ...stageOptions]}
              value={stageId}
              onValueChange={(v) => setFilter("stage", v === "all" ? "" : v)}
              placeholder="Filter by Stage"
              searchPlaceholder="Search stage..."
            />
            <SearchableSelect
              options={[{ value: "all", label: "All Agents (DO)" }, ...doOptions]}
              value={doId}
              onValueChange={(v) => setFilter("do", v === "all" ? "" : v)}
              placeholder="Filter by DO"
              searchPlaceholder="Search DO..."
            />
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setFilter("month", e.target.value)}
              aria-label="Filter by month and year"
              className="h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
        </div>

        <Card aria-busy={isFiltering}>
          <CardContent
            className={`p-0 transition-opacity ${isFiltering ? "opacity-60" : ""}`}
          >
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allVisibleSelected}
                      onCheckedChange={toggleAllVisible}
                      aria-label="Select all visible deals"
                    />
                  </TableHead>
                  <TableHead>Deal #</TableHead>
                  <SortableHead
                    label="Client"
                    active={sortKey === "clientName"}
                    direction={sortDir}
                    onSort={() => toggleSort("clientName")}
                  />
                  <TableHead>Product</TableHead>
                  <TableHead>Insurer</TableHead>
                  <TableHead>Payment Destination</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Assigned DO</TableHead>
                  <SortableHead
                    label="Gross Premium"
                    align="right"
                    active={sortKey === "grossPremium"}
                    direction={sortDir}
                    onSort={() => toggleSort("grossPremium")}
                  />
                  <SortableHead
                    label="Tagged Premium"
                    align="right"
                    active={sortKey === "taggedPremium"}
                    direction={sortDir}
                    onSort={() => toggleSort("taggedPremium")}
                  />
                  <TableHead className="text-right">Total Income</TableHead>
                  <SortableHead
                    label="Created"
                    active={sortKey === "createdAt"}
                    direction={sortDir}
                    onSort={() => toggleSort("createdAt")}
                  />
                  <TableHead className="text-right w-16">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((d) => {
                  const isSelected = selectedIds.has(d.id);
                  return (
                    <TableRow key={d.rowKey ?? d.id} data-state={isSelected ? "selected" : undefined}>
                      <TableCell>
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleRow(d.id)}
                          aria-label={`Select deal ${d.dealNumber}`}
                        />
                      </TableCell>
                      <TableCell className="font-semibold">
                        <Link href={`/deals/${d.id}`} className="text-primary hover:underline">
                          {d.dealNumber}
                        </Link>
                        {d.subLeadLabel && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            <span className="inline-flex items-center rounded bg-blue-50 dark:bg-blue-950/50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300">
                              Sub-Lead · {d.subLeadLabel}
                            </span>
                            {d.subLeadMonth && (
                              <span className="text-[10px] font-normal text-muted-foreground">
                                {d.subLeadMonth}
                              </span>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-semibold text-foreground max-w-[160px] whitespace-normal break-words">
                        {d.clientName}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {d.insuranceTypeName}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{d.companyName}</TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {d.paymentDestination === "insurance_company"
                          ? "Insurance Company"
                          : "Own Account"}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={d.stageName} />
                      </TableCell>
                      <TableCell className="text-muted-foreground">{d.doName}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {fmtPKR(Number(d.grossPremium))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {fmtPKR(Number(d.taggedPremium ?? 0))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                        {fmtPKR(Number(d.totalIncome ?? 0))}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {fmtDate(d.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button asChild variant="ghost" size="icon" className="h-8 w-8">
                                <Link href={`/deals/${d.id}`}>
                                  <Eye className="h-4 w-4" />
                                  <span className="sr-only">View deal {d.dealNumber}</span>
                                </Link>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>View deal</TooltipContent>
                          </Tooltip>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label="Delete deal"
                                className="h-8 w-8 text-destructive hover:text-destructive"
                                onClick={() => setDeleteTargets([d])}
                              >
                                <Trash2 className="h-4 w-4" />
                                <span className="sr-only">Delete deal {d.dealNumber}</span>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Delete deal</TooltipContent>
                          </Tooltip>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filtered.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={13} className="text-center py-12 text-muted-foreground">
                      {hasDealFilters(filters) || (totalCount ?? 0) > 0
                        ? "No deals match your filters."
                        : "No deals yet — create the first one."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            {pagination}
          </CardContent>
        </Card>

        <BulkActionBar selectedCount={selectedIds.size} onClear={() => setSelectedIds(new Set())}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full gap-1.5"
            onClick={handleExportSelected}
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="rounded-full gap-1.5"
            disabled={selectedIds.size === 0}
            onClick={() =>
              setDeleteTargets(deals.filter((d) => selectedIds.has(d.id)))
            }
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Selected
          </Button>
        </BulkActionBar>

        <ConfirmDialog
          open={deleteTargets !== null}
          onOpenChange={(next) => !next && setDeleteTargets(null)}
          title={
            (deleteTargets?.length ?? 0) > 1
              ? `Delete ${deleteTargets?.length} deals?`
              : `Delete deal ${deleteTargets?.[0]?.dealNumber ?? ""}?`
          }
          description="The deal is removed from lists, dashboards and the pipeline, but retained for audit. Admin or Management only."
          confirmLabel="Delete"
          destructive
          onConfirm={async () => {
            const targets = deleteTargets ?? [];
            if (targets.length === 0) return;
            const res = await softDeleteDealsAction({ dealIds: targets.map((t) => t.id) });
            if (res.error) {
              toast.error(res.error);
              return;
            }
            const deletedCount = res.data?.deletedCount ?? 0;
            const skipped = targets.length - deletedCount;
            if (skipped > 0) {
              toast.error(`${skipped} deal(s) were already deleted and were skipped.`);
            }
            if (deletedCount > 0) {
              toast.success(
                deletedCount === 1
                  ? `Deal ${targets[0].dealNumber} deleted.`
                  : `${deletedCount} deals deleted.`,
              );
            }
            setSelectedIds(new Set());
            setDeleteTargets(null);
            router.refresh();
          }}
        />
      </div>
    </TooltipProvider>
  );
}
