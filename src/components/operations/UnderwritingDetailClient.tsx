"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { ClipboardCheck, History, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addUnderwritingRequirementAction,
  ensureUnderwritingRequirementsAction,
  setUnderwritingRequirementStatusAction,
  updateUnderwritingStatusAction,
} from "@/actions/underwriting.actions";
import {
  REQUIREMENT_STATUSES,
  REQUIREMENT_STATUS_LABELS,
  REQUIREMENT_STATUS_STYLES,
  UNDERWRITING_STATUSES,
  type UnderwritingStatus,
} from "@/lib/underwriting";
import { DocumentPreviewDialog } from "@/components/shared/DocumentPreviewDialog";
import { uploadDocumentToR2 } from "@/lib/r2-client";

interface UnderwritingRequirement {
  id: string;
  label: string;
  mandatory: boolean;
  status: string;
  notes: string | null;
  sortOrder: number;
  updatedAt: string;
}

interface UnderwritingActivity {
  id: string;
  action: string;
  detail: string | null;
  actorName: string | null;
  createdAt: string;
}

interface UnderwritingDetailClientProps {
  request: {
    id: string;
    requestNo: string | null;
    insuranceClass: string;
    product: string | null;
    estimatedPremium: string | null;
    status: string;
    requestDate: string;
    client?: {
      fullName: string | null;
      companyName: string | null;
    } | null;
  };
  requirements?: UnderwritingRequirement[];
  activity?: UnderwritingActivity[];
  documents?: Array<{
    id: string;
    name: string;
    docType: string;
    filePath: string;
    createdAt: string;
  }>;
}

export function UnderwritingDetailClient({
  request,
  requirements = [],
  activity = [],
  documents = [],
}: UnderwritingDetailClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState(request.status);
  const [isPending, startTransition] = useTransition();
  const [isChecklistPending, startChecklistTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [docType, setDocType] = useState("Supporting Document");
  const [newRequirement, setNewRequirement] = useState("");
  const [newMandatory, setNewMandatory] = useState(true);
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    docType: string;
    filePath: string;
  } | null>(null);

  const handleRequirementStatus = (requirement: UnderwritingRequirement, next: string) => {
    startChecklistTransition(async () => {
      const result = await setUnderwritingRequirementStatusAction({
        requestId: request.id,
        requirementId: requirement.id,
        status: next as "pending" | "received" | "not_applicable" | "rejected" | "expired",
        notes: requirement.notes ?? undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`${requirement.label} marked ${REQUIREMENT_STATUS_LABELS[next] ?? next}.`);
      router.refresh();
    });
  };

  const handleAddRequirement = () => {
    if (newRequirement.trim().length < 2) {
      toast.error("Requirement label is required.");
      return;
    }
    startChecklistTransition(async () => {
      const result = await addUnderwritingRequirementAction({
        requestId: request.id,
        label: newRequirement.trim(),
        mandatory: newMandatory,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setNewRequirement("");
      setNewMandatory(true);
      toast.success("Requirement added.");
      router.refresh();
    });
  };

  const handleLoadTemplate = () => {
    startChecklistTransition(async () => {
      const result = await ensureUnderwritingRequirementsAction({ requestId: request.id });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(
        result.data?.added
          ? `${result.data.added} checklist item(s) added.`
          : "Checklist already matches the template.",
      );
      router.refresh();
    });
  };

  const receivedCount = requirements.filter((item) => item.status === "received").length;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const res = await uploadDocumentToR2({
      file,
      folder: "underwriting",
      entityId: request.id,
      docType,
    });
    setUploading(false);
    e.target.value = "";
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success("Underwriting document uploaded.");
    router.refresh();
  };

  const handleStatusChange = (newStatus: string) => {
    startTransition(async () => {
      try {
        const result = await updateUnderwritingStatusAction({
          requestId: request.id,
          status: newStatus as UnderwritingStatus,
        });

        if (result.error) {
          throw new Error(result.error);
        }

        setStatus(newStatus);
        toast.success("Status updated successfully");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to update status");
      }
    });
  };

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

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Main Details */}
      <div className="lg:col-span-2 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Request Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-sm text-muted-foreground">Request #</div>
                <div className="mt-1 font-mono text-sm font-medium">
                  {request.requestNo || "—"}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">
                  Request Date
                </div>
                <div className="mt-1 text-sm tabular-nums">
                  {format(new Date(request.requestDate), "dd MMM yyyy")}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">
                  Insurance Class
                </div>
                <div className="mt-1 text-sm font-medium">
                  {request.insuranceClass}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Product</div>
                <div className="mt-1 text-sm">{request.product || "—"}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">
                  Estimated Premium
                </div>
                <div className="mt-1 text-sm font-medium tabular-nums">
                  {request.estimatedPremium
                    ? parseFloat(request.estimatedPremium).toLocaleString(
                        "en-PK",
                        {
                          style: "currency",
                          currency: "PKR",
                          maximumFractionDigits: 0,
                        }
                      )
                    : "—"}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">
                  Current Status
                </div>
                <div className="mt-1">{getStatusBadge(status)}</div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Client Information</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <div className="font-medium">
                {request.client?.fullName || "—"}
              </div>
              {request.client?.companyName && (
                <div className="text-sm text-muted-foreground">
                  {request.client.companyName}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle className="text-base">Requirement Checklist</CardTitle>
              <p className="text-xs text-muted-foreground">
                {receivedCount} of {requirements.length} received
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1 text-xs"
              onClick={handleLoadTemplate}
              disabled={isChecklistPending}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Load Template
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {requirements.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No checklist items yet. Load the {request.insuranceClass} template or add a
                requirement below.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {requirements.map((requirement) => (
                  <div
                    key={requirement.id}
                    className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <span className="truncate">{requirement.label}</span>
                        {requirement.mandatory && (
                          <Badge variant="secondary" className="text-[10px]">
                            Required
                          </Badge>
                        )}
                      </div>
                      {requirement.notes && (
                        <p className="text-xs text-muted-foreground">{requirement.notes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="secondary"
                        className={REQUIREMENT_STATUS_STYLES[requirement.status] ?? ""}
                      >
                        {REQUIREMENT_STATUS_LABELS[requirement.status] ?? requirement.status}
                      </Badge>
                      <Select
                        value={requirement.status}
                        onValueChange={(value) => handleRequirementStatus(requirement, value)}
                        disabled={isChecklistPending}
                      >
                        <SelectTrigger className="h-8 w-36 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {REQUIREMENT_STATUSES.map((entry) => (
                            <SelectItem key={entry.value} value={entry.value}>
                              {entry.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2 rounded-md border border-dashed p-3 sm:flex-row sm:items-center">
              <Input
                value={newRequirement}
                onChange={(event) => setNewRequirement(event.target.value)}
                placeholder="Add a requirement..."
                className="h-9 flex-1 text-sm"
              />
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Checkbox
                  checked={newMandatory}
                  onCheckedChange={(checked) => setNewMandatory(checked === true)}
                />
                Mandatory
              </label>
              <Button
                size="sm"
                className="h-9 gap-1"
                onClick={handleAddRequirement}
                disabled={isChecklistPending}
              >
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Documents</CardTitle>
            <div className="flex items-center gap-2">
              <Input
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                placeholder="Document type"
                className="h-8 w-40 text-xs"
              />
              <Label
                htmlFor="uw-doc-upload"
                className="inline-flex h-8 cursor-pointer items-center rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent"
              >
                {uploading ? "Uploading..." : "+ Upload Document"}
              </Label>
              <Input
                id="uw-doc-upload"
                type="file"
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
                className="hidden"
                disabled={uploading}
                onChange={handleFileUpload}
              />
            </div>
          </CardHeader>
          <CardContent>
            {documents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No underwriting documents uploaded yet.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between py-2 text-sm"
                  >
                    <div>
                      <div className="font-medium">{doc.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {doc.docType} ·{" "}
                        {format(new Date(doc.createdAt), "dd MMM yyyy")}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setPreviewDoc({
                          name: doc.name,
                          docType: doc.docType,
                          filePath: doc.filePath,
                        })
                      }
                    >
                      View
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Sidebar: Status Updates */}
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Update Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Select value={status} onValueChange={handleStatusChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {UNDERWRITING_STATUSES.map((entry) => (
                  <SelectItem key={entry.value} value={entry.value}>
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isPending && (
              <p className="text-xs text-muted-foreground">Updating...</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center gap-2 space-y-0">
            <History className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">Activity</CardTitle>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
            ) : (
              <ol className="relative space-y-3 border-l border-border pl-4">
                {activity.map((entry) => (
                  <li key={entry.id} className="relative">
                    <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary" />
                    <p className="text-sm">{entry.detail ?? entry.action}</p>
                    <p className="text-xs text-muted-foreground">
                      {entry.actorName ?? "System"} ·{" "}
                      {format(new Date(entry.createdAt), "dd MMM yyyy HH:mm")}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Button
              variant="outline"
              className="w-full"
              disabled={status !== "won"}
            >
              Convert to Deal
            </Button>
            <p className="text-xs text-muted-foreground">
              Available when status is "Won"
            </p>
          </CardContent>
        </Card>
      </div>

      {previewDoc && (
        <DocumentPreviewDialog
          open={Boolean(previewDoc)}
          onOpenChange={(v) => {
            if (!v) setPreviewDoc(null);
          }}
          fileName={previewDoc.name}
          docType={previewDoc.docType}
          previewUrl={`/api/documents/file?key=${encodeURIComponent(previewDoc.filePath)}&name=${encodeURIComponent(previewDoc.name)}`}
          downloadUrl={`/api/documents/file?key=${encodeURIComponent(previewDoc.filePath)}&name=${encodeURIComponent(previewDoc.name)}&download=1`}
        />
      )}
    </div>
  );
}
