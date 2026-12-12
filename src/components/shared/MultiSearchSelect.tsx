"use client";

import * as React from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { SearchableOption } from "@/components/shared/SearchableSelect";

interface MultiSearchSelectProps {
  options: SearchableOption[];
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Label shown on the trigger when 2+ options are selected. */
  countLabel?: (count: number) => string;
  disabled?: boolean;
  className?: string;
}

/**
 * Searchable multi-select. Trigger styling is identical to
 * `SearchableSelect` so the two can sit side by side; an empty `values`
 * array means "no filter" (all options).
 */
export function MultiSearchSelect({
  options,
  values,
  onChange,
  placeholder = "Select options...",
  searchPlaceholder = "Search...",
  emptyText = "No results found.",
  countLabel = (count) => `${count} selected`,
  disabled = false,
  className,
}: MultiSearchSelectProps) {
  const [open, setOpen] = React.useState(false);
  const selected = React.useMemo(() => new Set(values), [values]);

  const label = React.useMemo(() => {
    if (values.length === 0) return placeholder;
    if (values.length === 1) {
      return options.find((option) => option.value === values[0])?.label ?? placeholder;
    }
    return countLabel(values.length);
  }, [values, options, placeholder, countLabel]);

  const toggle = (value: string) => {
    onChange(
      selected.has(value)
        ? values.filter((item) => item !== value)
        : [...values, value],
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            "w-full h-9 px-3 py-2 text-sm justify-between font-normal bg-background border-input hover:bg-background/80 shadow-xs",
            values.length === 0 && "text-muted-foreground",
            className,
          )}
        >
          <span className="truncate">{label}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[--radix-popover-trigger-width] p-0"
        align="start"
      >
        <Command>
          {options.length > 5 && (
            <CommandInput placeholder={searchPlaceholder} className="h-9" />
          )}
          <CommandList className="max-h-60 overflow-y-auto">
            <CommandEmpty className="p-3 text-xs text-muted-foreground text-center">
              {emptyText}
            </CommandEmpty>
            <CommandGroup>
              {options.map((option) => {
                const isSelected = selected.has(option.value);
                return (
                  <CommandItem
                    key={option.value}
                    value={`${option.label} ${option.sublabel ?? ""}`}
                    onSelect={() => toggle(option.value)}
                    className="flex items-center justify-between text-sm py-2 px-3 cursor-pointer"
                  >
                    <div className="flex flex-col truncate pr-2">
                      <span className="truncate font-medium">{option.label}</span>
                      {option.sublabel && (
                        <span className="text-xs text-muted-foreground truncate">
                          {option.sublabel}
                        </span>
                      )}
                    </div>
                    <Check
                      className={cn(
                        "h-4 w-4 shrink-0 text-primary",
                        isSelected ? "opacity-100" : "opacity-0",
                      )}
                    />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
        <div className="flex items-center justify-between border-t px-2 py-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => onChange([])}
            disabled={values.length === 0}
          >
            Clear
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => setOpen(false)}
          >
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
