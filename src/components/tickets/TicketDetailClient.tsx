"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addTicketReplyAction,
  deleteTicketAction,
  updateTicketStatusAction,
} from "@/actions/tickets.actions";
import { DocumentPreviewDialog } from "@/components/shared/DocumentPreviewDialog";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { uploadDocumentToR2 } from "@/lib/r2-client";

interface TicketMessage {
  id: string;
  message: string;
  attachmentUrl: string | null;
  authorName: string | null;
  createdAt: string;
}

interface TicketDetailClientProps {
  ticket: {
    id: string;
    ticketNumber: string;
    subject: string;
    description: string | null;
    department: string;
    category?: string | null;
    priority: string;
    status: string;
    createdAt: Date;
  };
  messages?: TicketMessage[];
  canReply?: boolean;
  canDelete?: boolean;
}

export function TicketDetailClient({
  ticket,
  messages = [],
  canReply = true,
  canDelete = false,
}: TicketDetailClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState(ticket.status);
  const [reply, setReply] = useState("");
  const [isPending, startTransition] = useTransition();
  const [isPosting, startPosting] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [previewAtt, setPreviewAtt] = useState<{
    fileName: string;
    attachmentUrl: string;
  } | null>(null);

  const attachments = messages.filter(
    (message): message is TicketMessage & { attachmentUrl: string } =>
      Boolean(message.attachmentUrl),
  );

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    e.target.value = "";
    setUploading(true);
    let uploaded = 0;
    let failed = 0;
    // Sequential on purpose: each upload inserts its own ticket message, and
    // serialising keeps the conversation order stable.
    for (const file of files) {
      const res = await uploadDocumentToR2({
        file,
        folder: "tickets",
        entityId: ticket.id,
        docType: "Ticket Attachment",
      });
      if (res.error) failed += 1;
      else uploaded += 1;
    }
    setUploading(false);
    if (uploaded > 0) {
      toast.success(
        uploaded === 1 ? "Attachment uploaded." : `${uploaded} attachments uploaded.`,
      );
      router.refresh();
    }
    if (failed > 0) {
      toast.error(
        failed === 1
          ? "1 attachment could not be uploaded."
          : `${failed} attachments could not be uploaded.`,
      );
    }
  };

  const handleStatusChange = (newStatus: string) => {
    startTransition(async () => {
      try {
        const result = await updateTicketStatusAction({
          ticketId: ticket.id,
          status: newStatus as
            "new" | "assigned" | "in_progress" | "on_hold" | "resolved" | "closed" | "reopened",
        });

        if (result.error) {
          throw new Error(result.error);
        }

        setStatus(newStatus);
        toast.success("Status updated successfully");
        router.refresh();
      } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : "Failed to update status");
      }
    });
  };

  const handleReply = (e: React.FormEvent) => {
    e.preventDefault();
    const message = reply.trim();
    if (!message) return;

    startPosting(async () => {
      const result = await addTicketReplyAction({
        ticketId: ticket.id,
        message,
      });

      if (result.error) {
        toast.error(result.error);
        return;
      }

      setReply("");
      toast.success("Reply posted.");
      router.refresh();
    });
  };

  const handleDelete = async () => {
    const result = await deleteTicketAction({ ticketId: ticket.id });
    if (result.error) {
      toast.error(result.error);
      return;
    }

    toast.success("Ticket deleted.");
    router.push("/tickets");
  };

  const getStatusBadge = (value: string) => {
    const variants: Record<string, { label: string; className: string }> = {
      new: { label: "New", className: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400" },
      open: { label: "Open", className: "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400" },
      in_progress: {
        label: "In Progress",
        className: "bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400",
      },
      waiting: {
        label: "Waiting",
        className: "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400",
      },
      resolved: {
        label: "Resolved",
        className: "bg-teal-100 text-teal-700 dark:bg-teal-950/40 dark:text-teal-400",
      },
      closed: { label: "Closed", className: "bg-muted text-foreground" },
    };

    const config = variants[value] || variants.new;
    return (
      <Badge variant="secondary" className={config.className}>
        {config.label}
      </Badge>
    );
  };

  const getPriorityBadge = (priority: string) => {
    const variants: Record<string, { label: string; className: string }> = {
      low: { label: "Low", className: "bg-muted text-foreground" },
      medium: { label: "Medium", className: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400" },
      high: { label: "High", className: "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400" },
      urgent: { label: "Urgent", className: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400" },
    };

    const config = variants[priority] || variants.medium;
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
            <CardTitle className="text-base">Ticket Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-sm text-muted-foreground">Ticket #</div>
                <div className="mt-1 font-mono text-sm font-medium">{ticket.ticketNumber}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Created</div>
                <div className="mt-1 text-sm tabular-nums">
                  {format(new Date(ticket.createdAt), "dd MMM yyyy HH:mm")}
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Department</div>
                <div className="mt-1 text-sm font-medium">{ticket.department}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Category</div>
                <div className="mt-1 text-sm font-medium">{ticket.category || "—"}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Priority</div>
                <div className="mt-1">{getPriorityBadge(ticket.priority)}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Status</div>
                <div className="mt-1">{getStatusBadge(status)}</div>
              </div>
            </div>

            <div className="pt-4 border-t">
              <div className="text-sm text-muted-foreground mb-2">Subject</div>
              <div className="font-medium">{ticket.subject}</div>
            </div>

            {ticket.description && (
              <div className="pt-4 border-t">
                <div className="text-sm text-muted-foreground mb-2">Description</div>
                <div className="text-sm whitespace-pre-wrap">{ticket.description}</div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Conversation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {messages.length === 0 ? (
              <p className="text-sm text-muted-foreground">No messages on this ticket yet.</p>
            ) : (
              messages.map((message) => {
                const attachmentUrl = message.attachmentUrl;
                return (
                  <div key={message.id} className="rounded-md border border-border p-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {message.authorName || "System"}
                      </span>
                      <span className="tabular-nums">
                        {format(new Date(message.createdAt), "dd MMM yyyy HH:mm")}
                      </span>
                    </div>
                    <p className="mt-1 text-sm whitespace-pre-wrap">{message.message}</p>
                    {attachmentUrl && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-2"
                        onClick={() =>
                          setPreviewAtt({
                            fileName: attachmentUrl.split("/").pop() ?? "attachment",
                            attachmentUrl,
                          })
                        }
                      >
                        View attachment
                      </Button>
                    )}
                  </div>
                );
              })
            )}

            {canReply && (
              <form onSubmit={handleReply} className="space-y-2 border-t border-border pt-4">
                <Label htmlFor="ticket-reply">Add reply</Label>
                <Textarea
                  id="ticket-reply"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  rows={3}
                  placeholder="Write an update or internal note..."
                />
                <Button type="submit" size="sm" disabled={isPosting || !reply.trim()}>
                  {isPosting ? "Posting..." : "Post Reply"}
                </Button>
              </form>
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
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="assigned">Assigned</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="on_hold">On Hold</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
                <SelectItem value="reopened">Reopened</SelectItem>
              </SelectContent>
            </Select>
            {isPending && <p className="text-xs text-muted-foreground">Updating...</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Attachments</CardTitle>
            <div>
              <Label
                htmlFor="ticket-file-upload"
                className="inline-flex h-8 cursor-pointer items-center rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent"
              >
                {uploading ? "Uploading..." : "+ Attach File"}
              </Label>
              <Input
                id="ticket-file-upload"
                type="file"
                multiple
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                className="hidden"
                disabled={uploading}
                onChange={handleAttachFile}
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {attachments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No attachments uploaded yet.</p>
            ) : (
              attachments.map((att) => {
                const fileName = att.attachmentUrl.split("/").pop() ?? "attachment";
                return (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 text-sm border-b border-border pb-2 last:border-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{att.message}</div>
                      <div className="text-xs text-muted-foreground">
                        {format(new Date(att.createdAt), "dd MMM yyyy HH:mm")}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setPreviewAtt({
                          fileName,
                          attachmentUrl: att.attachmentUrl,
                        })
                      }
                    >
                      View
                    </Button>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {canDelete && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ticket Actions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <Button
                type="button"
                variant="destructive"
                className="w-full"
                onClick={() => setDeleteOpen(true)}
                disabled={isPending}
              >
                Delete Ticket
              </Button>
              <p className="text-xs text-muted-foreground">
                Soft-deletes the ticket. Audit and financial history are kept.
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {previewAtt && (
        <DocumentPreviewDialog
          open={Boolean(previewAtt)}
          onOpenChange={(v) => {
            if (!v) setPreviewAtt(null);
          }}
          fileName={previewAtt.fileName}
          docType="Ticket Attachment"
          previewUrl={`/api/documents/file?key=${encodeURIComponent(previewAtt.attachmentUrl)}&name=${encodeURIComponent(previewAtt.fileName)}`}
          downloadUrl={`/api/documents/file?key=${encodeURIComponent(previewAtt.attachmentUrl)}&name=${encodeURIComponent(previewAtt.fileName)}&download=1`}
        />
      )}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ticket ${ticket.ticketNumber}?`}
        description="The ticket leaves the active queue for everyone, but its messages, attachments and audit trail are retained."
        confirmLabel="Delete ticket"
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}
