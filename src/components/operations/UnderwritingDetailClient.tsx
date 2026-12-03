"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { updateUnderwritingStatusAction } from "@/actions/underwriting.actions";
import { DocumentPreviewDialog } from "@/components/shared/DocumentPreviewDialog";
import { uploadDocumentToR2 } from "@/lib/r2-client";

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
  documents = [],
}: UnderwritingDetailClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState(request.status);
  const [isPending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [docType, setDocType] = useState("Supporting Document");
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    docType: string;
    filePath: string;
  } | null>(null);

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
    toast.success("Underwriting document uploaded to R2.");
    router.refresh();
  };

  const handleStatusChange = (newStatus: string) => {
    startTransition(async () => {
      try {
        const result = await updateUnderwritingStatusAction({
          requestId: request.id,
          status: newStatus as any,
        });

        if (result.error) {
          throw new Error(result.error);
        }

        setStatus(newStatus);
        toast.success("Status updated successfully");
      } catch (error: any) {
        toast.error(error.message || "Failed to update status");
      }
    });
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { label: string; className: string }> = {
      quotation_requested: {
        label: "Quotation Requested",
        className: "bg-amber-100 text-amber-700",
      },
      quotation_received: {
        label: "Quotation Received",
        className: "bg-blue-100 text-blue-700",
      },
      information_required: {
        label: "Info Required",
        className: "bg-orange-100 text-orange-700",
      },
      payment_pending: {
        label: "Payment Pending",
        className: "bg-purple-100 text-purple-700",
      },
      completed: {
        label: "Completed",
        className: "bg-teal-100 text-teal-700",
      },
      won: {
        label: "Won",
        className: "bg-emerald-100 text-emerald-700",
      },
      policy_issued: {
        label: "Policy Issued",
        className: "bg-green-100 text-green-700",
      },
    };

    const config = variants[status] || {
      label: status,
      className: "bg-slate-100 text-slate-700",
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
                <SelectItem value="quotation_requested">
                  Quotation Requested
                </SelectItem>
                <SelectItem value="quotation_received">
                  Quotation Received
                </SelectItem>
                <SelectItem value="information_required">
                  Info Required
                </SelectItem>
                <SelectItem value="payment_pending">
                  Payment Pending
                </SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="won">Won</SelectItem>
                <SelectItem value="policy_issued">Policy Issued</SelectItem>
              </SelectContent>
            </Select>
            {isPending && (
              <p className="text-xs text-muted-foreground">Updating...</p>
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
          previewUrl={`/api/r2/download?key=${encodeURIComponent(previewDoc.filePath)}&name=${encodeURIComponent(previewDoc.name)}`}
          downloadUrl={`/api/r2/download?key=${encodeURIComponent(previewDoc.filePath)}&name=${encodeURIComponent(previewDoc.name)}&download=1`}
        />
      )}
    </div>
  );
}
