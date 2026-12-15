"use client";

import * as React from "react";
import { CalendarIcon } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { toDateInput } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface DateFieldProps {
  /**
   * `yyyy-MM-dd` string (or a raw value straight from the database, which the
   * driver may hand back as a `Date`). Anything postgres.js returns is
   * normalized before it is parsed, so an unexpected type can never throw.
   */
  value?: string | Date | null;
  onChange: (date: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * DateField: Date picker with abbreviated month format (05 Oct 2022).
 * Value is ISO string (YYYY-MM-DD) for database compatibility.
 * 
 * UI Invariance: Styled exactly like standard Input/Select trigger.
 * Best Practice: Abbreviated month names prevent regional day/month confusion.
 */
export function DateField({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  className,
}: DateFieldProps) {
  const [open, setOpen] = React.useState(false);

  const iso = React.useMemo(() => toDateInput(value), [value]);

  const dateObj = React.useMemo(() => {
    if (!iso) return undefined;
    const parsed = new Date(`${iso}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }, [iso]);

  const displayText = dateObj
    ? format(dateObj, "dd MMM yyyy") // 05 Oct 2022
    : placeholder;
  
  const handleSelect = (date: Date | undefined) => {
    if (date) {
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, "0");
      const dd = String(date.getDate()).padStart(2, "0");
      onChange(`${yyyy}-${mm}-${dd}`);
      setOpen(false);
    }
  };
  
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn(
            "w-full h-9 justify-start text-left font-normal",
            "px-3 py-2 text-sm bg-background border-input hover:bg-background/80",
            "shadow-sm",
            !iso && "text-muted-foreground",
            className
          )}
        >
          <CalendarIcon className="mr-2 h-4 w-4" />
          {displayText}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={dateObj}
          onSelect={handleSelect}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}
