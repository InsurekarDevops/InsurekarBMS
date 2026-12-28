"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  SearchableSelect,
  type SearchableOption,
} from "@/components/shared/SearchableSelect";
import { assignDealOwnerAction } from "@/actions/deals.actions";
import { fmtDate, fmtPKR } from "@/lib/format";

export interface UnassignedDealRow {
  id: string;
  dealNumber: string;
  dealType: string;
  grossPremium: string;
  createdAt: string;
}

export function UnassignedLeadsClient({
  rows,
  doOptions,
  teamLeadOptions,
}: {
  rows: UnassignedDealRow[];
  doOptions: SearchableOption[];
  teamLeadOptions: SearchableOption[];
}) {
  const router = useRouter();
  const [selectedDo, setSelectedDo] = useState<Record<string, string>>({});
  const [selectedTl, setSelectedTl] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const handleAssign = async (
    dealId: string,
    field: "assignedDoId" | "teamLeadId",
  ) => {
    const userId =
      field === "assignedDoId" ? selectedDo[dealId] : selectedTl[dealId];
    if (!userId) {
      toast.error(
        field === "assignedDoId"
          ? "Please select a DO first."
          : "Please select a Team Lead first.",
      );
      return;
    }

    const key = `${dealId}:${field}`;
    setBusyKey(key);
    const res = await assignDealOwnerAction({ dealId, field, userId });
    setBusyKey(null);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success("Assigned successfully.");
    router.refresh();
  };

  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Unassigned Leads
        </h1>
        <p className="text-sm text-muted-foreground">
          Deals with no Development Officer assigned ({rows.length}). Tag them
          to a Team Lead or DO.
        </p>
      </div>
      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Deal #</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Deal Type</th>
                <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gross Premium</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Created</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Assign DO</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Assign Team Lead</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((d) => (
                <tr key={d.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium whitespace-nowrap">
                    <Link
                      href={`/deals/${d.id}`}
                      className="text-primary hover:underline"
                    >
                      {d.dealNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-3 capitalize">{d.dealType}</td>
                  <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                    {fmtPKR(Number(d.grossPremium))}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                    {fmtDate(d.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 min-w-[230px]">
                      <SearchableSelect
                        options={doOptions}
                        value={selectedDo[d.id] ?? ""}
                        onValueChange={(v) =>
                          setSelectedDo((prev) => ({ ...prev, [d.id]: v }))
                        }
                        placeholder="Select DO"
                        searchPlaceholder="Search DO..."
                      />
                      <Button
                        size="sm"
                        disabled={busyKey === `${d.id}:assignedDoId`}
                        onClick={() => handleAssign(d.id, "assignedDoId")}
                      >
                        Assign
                      </Button>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 min-w-[230px]">
                      <SearchableSelect
                        options={teamLeadOptions}
                        value={selectedTl[d.id] ?? ""}
                        onValueChange={(v) =>
                          setSelectedTl((prev) => ({ ...prev, [d.id]: v }))
                        }
                        placeholder="Select Team Lead"
                        searchPlaceholder="Search Team Lead..."
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyKey === `${d.id}:teamLeadId`}
                        onClick={() => handleAssign(d.id, "teamLeadId")}
                      >
                        Assign
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-muted-foreground"
                  >
                    All deals are currently assigned to a Development Officer.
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
