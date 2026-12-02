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
import { createUnderwritingRequestAction } from "@/actions/underwriting.actions";

export function NewUnderwritingRequestClient() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [clientId, setClientId] = useState("");
  const [insuranceClass, setInsuranceClass] = useState<string>("marine");
  const [product, setProduct] = useState("");
  const [estimatedPremium, setEstimatedPremium] = useState("0");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!clientId || !product || !estimatedPremium) {
      toast.error("Please fill in all required fields");
      return;
    }

    startTransition(async () => {
      try {
        const result = await createUnderwritingRequestAction({
          clientId,
          insuranceClass: insuranceClass as any,
          product,
          estimatedPremium,
        });

        if (result.error) {
          throw new Error(result.error);
        }

        toast.success("Underwriting request created successfully");
        router.push("/operations/underwriting");
      } catch (error: any) {
        toast.error(error.message || "Failed to create request");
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
            <Input
              id="client"
              placeholder="Client UUID (SearchableSelect would go here)"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              required
            />
            <p className="text-xs text-muted-foreground">
              In production, this would be a SearchableSelect with client dropdown
            </p>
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
                <SelectItem value="marine">Marine</SelectItem>
                <SelectItem value="fire">Fire</SelectItem>
                <SelectItem value="engineering">Engineering</SelectItem>
                <SelectItem value="health">Health</SelectItem>
                <SelectItem value="motor">Motor</SelectItem>
                <SelectItem value="miscellaneous">Miscellaneous</SelectItem>
                <SelectItem value="guarantee">Guarantee</SelectItem>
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
