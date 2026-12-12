"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { createTicketAction } from "@/actions/tickets.actions";
import {
  TICKET_CATEGORIES,
  TICKET_DEPARTMENT_LABELS,
  TICKET_DEPARTMENTS,
} from "@/lib/service-desk";

const NONE = "__none__";

function optionalId(value: string): string | undefined {
  return value && value !== NONE ? value : undefined;
}

interface NewTicketClientProps {
  clientOptions?: SearchableOption[];
  dealOptions?: SearchableOption[];
  assigneeOptions?: SearchableOption[];
}

export function NewTicketClient({
  clientOptions = [],
  dealOptions = [],
  assigneeOptions = [],
}: NewTicketClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [department, setDepartment] = useState("operations");
  const [priority, setPriority] = useState("medium");
  const [assignedTo, setAssignedTo] = useState(NONE);
  const [dueDate, setDueDate] = useState("");
  const [clientId, setClientId] = useState(NONE);
  const [dealId, setDealId] = useState(NONE);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!subject || subject.length < 5) {
      toast.error("Subject must be at least 5 characters");
      return;
    }

    startTransition(async () => {
      try {
        const result = await createTicketAction({
          subject,
          description: description || undefined,
          category: category || undefined,
          department: department as (typeof TICKET_DEPARTMENTS)[number],
          priority: priority as "low" | "medium" | "high" | "critical",
          assignedTo: optionalId(assignedTo),
          dueDate: dueDate || undefined,
          clientId: optionalId(clientId),
          dealId: optionalId(dealId),
        });

        if (result.error) {
          throw new Error(result.error);
        }

        toast.success("Support ticket created successfully");
        router.push("/tickets");
      } catch (error: unknown) {
        toast.error(error instanceof Error ? error.message : "Failed to create ticket");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ticket Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="subject">
              Subject <span className="text-destructive">*</span>
            </Label>
            <Input
              id="subject"
              placeholder="Brief description of the issue"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              placeholder="Detailed description of the issue or request..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              className="resize-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Department</Label>
              <SearchableSelect
                options={TICKET_DEPARTMENTS.map((value) => ({
                  value,
                  label: TICKET_DEPARTMENT_LABELS[value],
                }))}
                value={department}
                onValueChange={setDepartment}
                placeholder="Select department..."
                searchPlaceholder="Search department..."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="category">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger id="category">
                  <SelectValue placeholder="Select category..." />
                </SelectTrigger>
                <SelectContent>
                  {TICKET_CATEGORIES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="priority">Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger id="priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Assign To</Label>
              <SearchableSelect
                options={[{ value: NONE, label: "Unassigned" }, ...assigneeOptions]}
                value={assignedTo}
                onValueChange={setAssignedTo}
                placeholder="Unassigned"
                searchPlaceholder="Search team member..."
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="due-date">Due Date</Label>
              <Input
                id="due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Related Client</Label>
              <SearchableSelect
                options={[{ value: NONE, label: "No client" }, ...clientOptions]}
                value={clientId}
                onValueChange={setClientId}
                placeholder="No client"
                searchPlaceholder="Search client..."
              />
            </div>

            <div className="space-y-1.5">
              <Label>Related Deal</Label>
              <SearchableSelect
                options={[{ value: NONE, label: "No deal" }, ...dealOptions]}
                value={dealId}
                onValueChange={setDealId}
                placeholder="No deal"
                searchPlaceholder="Search deal #..."
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" onClick={() => router.back()} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Creating..." : "Create Ticket"}
        </Button>
      </div>
    </form>
  );
}
