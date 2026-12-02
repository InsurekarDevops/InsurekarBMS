"use client";

import * as React from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { SearchableSelect, type SearchableOption } from "@/components/shared/SearchableSelect";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

interface B2BTakerFieldProps {
  takerType: "internal" | "external";
  onTakerTypeChange: (type: "internal" | "external") => void;
  internalTakerId: string;
  onInternalTakerIdChange: (id: string) => void;
  externalTakerName: string;
  onExternalTakerNameChange: (name: string) => void;
  profileOptions: SearchableOption[];
  disabled?: boolean;
}

/**
 * B2BTakerField: Toggle between internal profile and external partner for B2B commission.
 * 
 * UI Invariance: Matches existing form field styling.
 * Best Practice: SearchableSelect for internal profiles, plain input for external.
 */
export function B2BTakerField({
  takerType,
  onTakerTypeChange,
  internalTakerId,
  onInternalTakerIdChange,
  externalTakerName,
  onExternalTakerNameChange,
  profileOptions,
  disabled = false,
}: B2BTakerFieldProps) {
  return (
    <div className="space-y-3">
      <Label>B2B Commission Taker</Label>
      
      <RadioGroup
        value={takerType}
        onValueChange={(v) => onTakerTypeChange(v as "internal" | "external")}
        disabled={disabled}
        className="flex gap-4"
      >
        <div className="flex items-center space-x-2">
          <RadioGroupItem value="internal" id="taker-internal" />
          <Label htmlFor="taker-internal" className="font-normal cursor-pointer">
            Internal Team Member
          </Label>
        </div>
        <div className="flex items-center space-x-2">
          <RadioGroupItem value="external" id="taker-external" />
          <Label htmlFor="taker-external" className="font-normal cursor-pointer">
            External Partner
          </Label>
        </div>
      </RadioGroup>

      {takerType === "internal" ? (
        <div className="space-y-1.5">
          <Label htmlFor="internal-taker">Select Team Member</Label>
          <SearchableSelect
            options={profileOptions}
            value={internalTakerId}
            onValueChange={onInternalTakerIdChange}
            disabled={disabled}
            placeholder="Select team member..."
            searchPlaceholder="Search by name or email..."
          />
          <p className="text-xs text-muted-foreground">
            B2B commission will be tracked against this team member's profile
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="external-taker">External Partner Name</Label>
          <Input
            id="external-taker"
            value={externalTakerName}
            onChange={(e) => onExternalTakerNameChange(e.target.value)}
            disabled={disabled}
            placeholder="Enter external partner or agency name..."
          />
          <p className="text-xs text-muted-foreground">
            Use for brokers, agencies, or partners outside your team
          </p>
        </div>
      )}
    </div>
  );
}
