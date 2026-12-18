"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Plus, Search } from "lucide-react";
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
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  UNDERWRITING_CLASSES,
  UNDERWRITING_CLASS_LABELS,
  UNDERWRITING_STATUS_LABELS,
  UNDERWRITING_STATUS_STYLES,
} from "@/lib/underwriting";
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

const KPI_ROWS = [
  { key: "total", label: "Total Requests" },
  { key: "pending", label: "Pending" },
  { key: "infoRequired", label: "Info Required" },
  { key: "paymentPending", label: "Payment Pending" },
  { key: "completed", label: "Completed" },
  { key: "won", label: "Won" },
] as const;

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
    return (
      <Badge
        variant="secondary"
        className={UNDERWRITING_STATUS_STYLES[status] ?? "bg-muted text-foreground"}
      >
        {UNDERWRITING_STATUS_LABELS[status] ?? status}
      </Badge>
    );
  };

  const getClassLabel = (insuranceClass: string) => {
    return UNDERWRITING_CLASS_LABELS[insuranceClass] || insuranceClass;
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {KPI_ROWS.map((entry) => (
          <Card key={entry.key}>
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{entry.label}</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {kpis[entry.key]}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters & New Button */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by request #, client, or product..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={classFilter} onValueChange={setClassFilter}>
          <SelectTrigger className="w-full sm:w-48">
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
          <SelectTrigger className="w-full sm:w-48">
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
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Request #</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Class</TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Est. Premium</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Agent</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRequests.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={8}
                    className="py-8 text-center text-muted-foreground"
                  >
                    No requests found
                  </TableCell>
                </TableRow>
              ) : (
                filteredRequests.map((req) => (
                  <TableRow
                    key={req.id}
                    className="cursor-pointer"
                    onClick={() =>
                      router.push(`/operations/underwriting/${req.id}`)
                    }
                  >
                    <TableCell className="font-mono text-xs font-medium">
                      {req.requestNo || "—"}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">
                        {req.clientName || "—"}
                      </div>
                      {req.clientCompany && (
                        <div className="text-xs text-muted-foreground">
                          {req.clientCompany}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>{getClassLabel(req.insuranceClass)}</TableCell>
                    <TableCell>{req.product || "—"}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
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
                    </TableCell>
                    <TableCell>{getStatusBadge(req.status)}</TableCell>
                    <TableCell>{req.agentName || "—"}</TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {format(new Date(req.requestDate), "dd MMM yyyy")}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
