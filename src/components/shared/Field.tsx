import * as React from "react";
import { Label } from "@/components/ui/label";

/**
 * Labelled form row shared by the operations dialogs (dispatch, expenses,
 * refunds). Identical markup previously lived in all three files.
 */
export function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
    </div>
  );
}
