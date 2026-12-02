"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Converts numeric amount to words (Pakistani Rupees).
 * Example: 12500 → "Twelve Thousand Five Hundred Rupees"
 */
export function amountInWords(amount: number): string {
  if (!amount || amount === 0) return "Zero Rupees";
  
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const teens = ["Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  
  const convertLessThanThousand = (n: number): string => {
    if (n === 0) return "";
    if (n < 10) return ones[n];
    if (n < 20) return teens[n - 10];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
    return ones[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " + convertLessThanThousand(n % 100) : "");
  };
  
  const absAmount = Math.floor(Math.abs(amount));
  
  if (absAmount < 1000) {
    return convertLessThanThousand(absAmount) + " Rupees";
  }
  
  if (absAmount < 100000) {
    const thousands = Math.floor(absAmount / 1000);
    const remainder = absAmount % 1000;
    return convertLessThanThousand(thousands) + " Thousand" + 
           (remainder ? " " + convertLessThanThousand(remainder) : "") + " Rupees";
  }
  
  if (absAmount < 10000000) {
    const lakhs = Math.floor(absAmount / 100000);
    const remainder = absAmount % 100000;
    let result = convertLessThanThousand(lakhs) + " Lakh";
    if (remainder >= 1000) {
      result += " " + convertLessThanThousand(Math.floor(remainder / 1000)) + " Thousand";
    }
    if (remainder % 1000) {
      result += " " + convertLessThanThousand(remainder % 1000);
    }
    return result + " Rupees";
  }
  
  const crores = Math.floor(absAmount / 10000000);
  const remainder = absAmount % 10000000;
  let result = convertLessThanThousand(crores) + " Crore";
  if (remainder >= 100000) {
    result += " " + convertLessThanThousand(Math.floor(remainder / 100000)) + " Lakh";
  }
  if ((remainder % 100000) >= 1000) {
    result += " " + convertLessThanThousand(Math.floor((remainder % 100000) / 1000)) + " Thousand";
  }
  if (remainder % 1000) {
    result += " " + convertLessThanThousand(remainder % 1000);
  }
  return result + " Rupees";
}

interface MoneyInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string;
  showInWords?: boolean;
  error?: string;
}

/**
 * MoneyInput: Currency input with live amount-in-words display.
 * Validates format and shows Pakistani Rupee representation.
 * 
 * UI Invariance: Matches standard Input styling exactly.
 * Best Practice: Use with Zod schema `z.string().regex(/^\d+(\.\d{1,4})?$/)`
 */
export function MoneyInput({
  label,
  showInWords = true,
  error,
  value,
  onChange,
  className,
  ...props
}: MoneyInputProps) {
  const numericValue = React.useMemo(() => {
    return parseFloat(String(value || "0"));
  }, [value]);
  
  const words = React.useMemo(() => {
    return amountInWords(numericValue);
  }, [numericValue]);
  
  return (
    <div className="space-y-1.5">
      {label && <Label htmlFor={props.id}>{label}</Label>}
      <Input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={onChange}
        className={cn(
          error && "border-destructive focus-visible:ring-destructive",
          className
        )}
        {...props}
      />
      {showInWords && numericValue > 0 && (
        <p className="text-xs text-muted-foreground italic">
          {words}
        </p>
      )}
      {error && (
        <p className="text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}
