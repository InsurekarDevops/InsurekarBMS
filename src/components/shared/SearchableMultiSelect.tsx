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

interface SearchableMultiSelectProps {
  options: SearchableOption[];
  values: string[];
  onValuesChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  /** Hide the search box even when there are more than five options. */
  alwaysSearchable?: boolean;
}

/**
 * Multi-select counterpart to SearchableSelect. Keeps the same trigger styling
 * and command palette so dynamic database lists behave consistently.
 */
export function SearchableMultiSelect({
  options,
  values,
  onValuesChange,
  placeholder = "Select options...",
  searchPlaceholder = "Search...",
  emptyText = "No results found.",
  disabled = false,
  className,
  alwaysSearchable = false,
}: SearchableMultiSelectProps) {
  const [open, setOpen] = React.useState(false);
  const selectedSet = React.useMemo(() => new Set(values), [values]);

  const selectedLabels = React.useMemo(
    () =>
      options
        .filter((option) => selectedSet.has(option.value))
        .map((option) => option.label),
    [options, selectedSet],
  );

  const summary =
    selectedLabels.length === 0
      ? placeholder
      : selectedLabels.length <= 2
        ? selectedLabels.join(", ")
        : `${selectedLabels.slice(0, 2).join(", ")} +${selectedLabels.length - 2}`;

  const toggle = (value: string) => {
    onValuesChange(
      selectedSet.has(value)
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
            selectedLabels.length === 0 && "text-muted-foreground",
            className,
          )}
        >
          <span className="truncate">{summary}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[--radix-popover-trigger-width] p-0"
        align="start"
      >
        <Command>
          {(alwaysSearchable || options.length > 5) && (
            <CommandInput placeholder={searchPlaceholder} className="h-9" />
          )}
          <CommandList className="max-h-60 overflow-y-auto">
            <CommandEmpty className="p-3 text-xs text-muted-foreground text-center">
              {emptyText}
            </CommandEmpty>
            <CommandGroup>
              {options.map((option) => {
                const selected = selectedSet.has(option.value);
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
                        selected ? "opacity-100" : "opacity-0",
                      )}
                    />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
