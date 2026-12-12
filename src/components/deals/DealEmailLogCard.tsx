"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Mail, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { logDealEmailAction } from "@/actions/deals.actions";

export interface DealEmailLogEntry {
  id: string;
  recipient: string;
  subject: string;
  body: string | null;
  status: string;
  sentByName: string;
  createdAt: string;
}

const STATUS_STYLES: Record<string, string> = {
  sent: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  logged: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  failed: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400",
};

export function DealEmailLogCard({
  dealId,
  entries,
}: {
  dealId: string;
  entries: DealEmailLogEntry[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState<"sent" | "logged" | "failed">("logged");

  const submit = () => {
    startTransition(async () => {
      const result = await logDealEmailAction({
        dealId,
        recipient,
        subject,
        body: body || undefined,
        status,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(
        status === "sent"
          ? "Email logged as sent."
          : status === "failed"
            ? "Email logged as failed."
            : "Email logged.",
      );
      setOpen(false);
      setRecipient("");
      setSubject("");
      setBody("");
      setStatus("logged");
      router.refresh();
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="h-4 w-4 text-muted-foreground" />
          Email Log
        </CardTitle>
        <Button size="sm" variant="outline" className="gap-1" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Log Email
        </Button>
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No emails logged for this deal yet.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((entry) => (
              <li key={entry.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{entry.subject}</span>
                  <Badge variant="secondary" className={STATUS_STYLES[entry.status] ?? ""}>
                    {entry.status}
                  </Badge>
                </div>
                <div className="text-xs text-muted-foreground">
                  To {entry.recipient} · {entry.sentByName} ·{" "}
                  {format(new Date(entry.createdAt), "dd MMM yyyy HH:mm")}
                </div>
                {entry.body && (
                  <p className="line-clamp-2 whitespace-pre-wrap text-xs text-muted-foreground">
                    {entry.body}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Log Client Email</DialogTitle>
            <DialogDescription>
              Record an email sent outside the system. Nothing is delivered from here.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">
                Recipient <span className="text-destructive">*</span>
              </Label>
              <Input
                type="email"
                value={recipient}
                onChange={(event) => setRecipient(event.target.value)}
                placeholder="client@example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Subject <span className="text-destructive">*</span>
              </Label>
              <Input
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="Payment received — INV-2026-001"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Body</Label>
              <Textarea
                rows={4}
                className="resize-none"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Optional message body."
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Status</Label>
              <Select value={status} onValueChange={(value) => setStatus(value as typeof status)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="logged">Logged (sent elsewhere)</SelectItem>
                  <SelectItem value="sent">Sent</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={isPending}>
              {isPending ? "Saving..." : "Save Email Log"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
