"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MoneyInput } from "@/components/shared/MoneyInput";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { UNDERWRITING_CLASSES, type UnderwritingClass } from "@/lib/underwriting";
import { normalizeMoneyForSubmit } from "@/lib/money";
import { createUnderwritingRequestAction } from "@/actions/underwriting.actions";

export interface UnderwritingClientOption {
  id: string;
  companyName: string | null;
  fullName: string | null;
}

export function NewUnderwritingRequestClient({
  clients = [],
}: {
  clients?: UnderwritingClientOption[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [clientId, setClientId] = useState("");
  const [insuranceClass, setInsuranceClass] = useState<string>("marine");
  const [product, setProduct] = useState("");
  const [estimatedPremium, setEstimatedPremium] = useState("0");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const normalizedPremium = normalizeMoneyForSubmit(estimatedPremium, "");
    if (!clientId || !product.trim() || !normalizedPremium) {
      toast.error("Please fill in all required fields");
      return;
    }

    startTransition(async () => {
      try {
        const result = await createUnderwritingRequestAction({
          clientId,
          insuranceClass: insuranceClass as UnderwritingClass,
          product,
          estimatedPremium: normalizedPremium,
        });

        if (result.error) {
          throw new Error(result.error);
        }

        toast.success("Underwriting request created successfully");
        router.push("/operations/underwriting");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to create request");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Request Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="client">
              Client <span className="text-destructive">*</span>
            </Label>
            <SearchableSelect
              options={clients.map((client) => ({
                value: client.id,
                label: client.companyName || client.fullName || "Unnamed client",
                sublabel:
                  client.companyName && client.fullName ? client.fullName : undefined,
              }))}
              value={clientId}
              onValueChange={setClientId}
              placeholder="Select client..."
              searchPlaceholder="Search by client or company..."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="insurance-class">
              Insurance Class <span className="text-destructive">*</span>
            </Label>
            <Select value={insuranceClass} onValueChange={setInsuranceClass}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {UNDERWRITING_CLASSES.map((entry) => (
                  <SelectItem key={entry.value} value={entry.value}>
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product">
              Product/Coverage <span className="text-destructive">*</span>
            </Label>
            <Input
              id="product"
              placeholder="e.g., Marine Cargo Insurance"
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="estimated-premium">
              Estimated Premium <span className="text-destructive">*</span>
            </Label>
            <MoneyInput
              id="estimated-premium"
              value={estimatedPremium}
              onChange={(e) => setEstimatedPremium(e.target.value)}
              placeholder="0.00"
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.back()}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Creating..." : "Create Request"}
        </Button>
      </div>
    </form>
  );
}
