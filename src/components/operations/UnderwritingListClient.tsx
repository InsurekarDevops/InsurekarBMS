"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Plus, Search, Filter } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { UNDERWRITING_CLASSES, UNDERWRITING_CLASS_LABELS } from "@/lib/underwriting";
import { UnderwritingChecklistSettings } from "./UnderwritingChecklistSettings";

interface UnderwritingRequest {
  id: string;
  requestNo: string | null;
  clientId: string | null;
  clientName: string | null;
  clientCompany: string | null;
  insuranceClass: string;
  product: string | null;
  estimatedPremium: string | null;
  status: string;
  requestDate: string;
  agentName: string | null;
  createdAt: Date;
}

interface UnderwritingListClientProps {
  initialRequests: UnderwritingRequest[];
  kpis: {
    total: number;
    pending: number;
    infoRequired: number;
    paymentPending: number;
    completed: number;
    won: number;
  };
  canManageChecklist?: boolean;
}

export function UnderwritingListClient({
  initialRequests,
  kpis,
  canManageChecklist = false,
}: UnderwritingListClientProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [classFilter, setClassFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const filteredRequests = initialRequests.filter((req) => {
    const matchesSearch =
      req.requestNo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      req.clientName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      req.clientCompany?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      req.product?.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesClass =
      classFilter === "all" || req.insuranceClass === classFilter;
    const matchesStatus = statusFilter === "all" || req.status === statusFilter;

    return matchesSearch && matchesClass && matchesStatus;
  });

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { label: string; className: string }> = {
      quotation_requested: {
        label: "Quotation Requested",
        className: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
      },
      quotation_received: {
        label: "Quotation Received",
        className: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
      },
      information_required: {
        label: "Info Required",
        className: "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400",
      },
      payment_pending: {
        label: "Payment Pending",
        className: "bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400",
      },
      completed: {
        label: "Completed",
        className: "bg-teal-100 text-teal-700 dark:bg-teal-950/40 dark:text-teal-400",
      },
      won: {
        label: "Won",
        className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
      },
      policy_issued: {
        label: "Policy Issued",
        className: "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400",
      },
    };

    const config = variants[status] || {
      label: status,
      className: "bg-muted text-foreground",
    };
    return (
      <Badge variant="secondary" className={config.className}>
        {config.label}
      </Badge>
    );
  };

  const getClassLabel = (insuranceClass: string) => {
    return UNDERWRITING_CLASS_LABELS[insuranceClass] || insuranceClass;
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Total Requests</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.total}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Pending</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.pending}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Info Required</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.infoRequired}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Payment Pending</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.paymentPending}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Completed</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.completed}
          </div>
        </div>
        <div className="rounded-lg border bg-card p-4">
          <div className="text-sm text-muted-foreground">Won</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {kpis.won}
          </div>
        </div>
      </div>

      {/* Filters & New Button */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by request #, client, or product..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={classFilter} onValueChange={setClassFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Insurance Class" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Classes</SelectItem>
            {UNDERWRITING_CLASSES.map((entry) => (
              <SelectItem key={entry.value} value={entry.value}>
                {entry.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="quotation_requested">
              Quotation Requested
            </SelectItem>
            <SelectItem value="quotation_received">
              Quotation Received
            </SelectItem>
            <SelectItem value="information_required">Info Required</SelectItem>
            <SelectItem value="payment_pending">Payment Pending</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="won">Won</SelectItem>
            <SelectItem value="policy_issued">Policy Issued</SelectItem>
          </SelectContent>
        </Select>
        {canManageChecklist && <UnderwritingChecklistSettings />}
        <Button onClick={() => router.push("/operations/underwriting/new")}>
          <Plus className="mr-2 h-4 w-4" />
          New Request
        </Button>
      </div>

      {/* Requests Table */}
      <div className="rounded-lg border">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="px-4 py-3 text-left text-sm font-medium">
                  Request #
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium">
                  Client
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium">
                  Class
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium">
                  Product
                </th>
                <th className="px-4 py-3 text-right text-sm font-medium">
                  Est. Premium
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium">
                  Agent
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium">
                  Date
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-sm text-muted-foreground"
                  >
                    No requests found
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => (
                  <tr
                    key={req.id}
                    className="cursor-pointer hover:bg-muted/30"
                    onClick={() =>
                      router.push(`/operations/underwriting/${req.id}`)
                    }
                  >
                    <td className="px-4 py-3 font-mono text-sm font-medium">
                      {req.requestNo || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">
                        {req.clientName || "—"}
                      </div>
                      {req.clientCompany && (
                        <div className="text-xs text-muted-foreground">
                          {req.clientCompany}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {getClassLabel(req.insuranceClass)}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {req.product || "—"}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {req.estimatedPremium
                        ? parseFloat(req.estimatedPremium).toLocaleString(
                            "en-PK",
                            {
                              style: "currency",
                              currency: "PKR",
                              maximumFractionDigits: 0,
                            }
                          )
                        : "—"}
                    </td>
                    <td className="px-4 py-3">{getStatusBadge(req.status)}</td>
                    <td className="px-4 py-3 text-sm">
                      {req.agentName || "—"}
                    </td>
                    <td className="px-4 py-3 text-sm tabular-nums">
                      {format(new Date(req.requestDate), "dd MMM yyyy")}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
