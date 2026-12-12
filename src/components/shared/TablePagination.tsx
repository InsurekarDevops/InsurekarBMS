"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PAGE_SIZES, paginationMeta } from "@/lib/pagination";

interface TablePaginationProps {
  /** Total rows matching the current filters (not the rows on screen). */
  total: number;
  page: number;
  pageSize: number;
  /** Plural noun shown in the summary, e.g. "receivables". */
  unit?: string;
}

/**
 * Footer for long tables: "Showing 1–50 of 320 records" plus a page-size
 * selector and prev/next. State lives in the URL (`?page=&size=`) so links are
 * shareable, the back button works, and the query stays server-side.
 */
export function TablePagination({ total, page, pageSize, unit = "records" }: TablePaginationProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const meta = paginationMeta(total, { page, pageSize, offset: (page - 1) * pageSize });

  const goto = useCallback(
    (nextPage: number, nextSize: number) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextPage <= 1) params.delete("page");
      else params.set("page", String(nextPage));
      if (nextSize === PAGE_SIZES[0]) params.delete("size");
      else params.set("size", String(nextSize));
      const query = params.toString();
      router.push(query ? `${pathname}?${query}` : pathname);
    },
    [pathname, router, searchParams],
  );

  if (total === 0) return null;

  return (
    <div className="flex flex-col gap-3 border-t px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <div>
        Showing{" "}
        <span className="font-medium text-foreground">
          {meta.start}–{meta.end}
        </span>{" "}
        of <span className="font-medium text-foreground">{meta.total}</span> {unit}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span>Rows per page</span>
          <Select
            value={String(meta.pageSize)}
            onValueChange={(v) => goto(1, Number(v))}
          >
            <SelectTrigger aria-label="Rows per page" className="h-8 w-[72px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <span className="tabular-nums">
          Page {meta.page} of {meta.totalPages}
        </span>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 px-2"
            disabled={!meta.hasPrev}
            onClick={() => goto(meta.page - 1, meta.pageSize)}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 px-2"
            disabled={!meta.hasNext}
            onClick={() => goto(meta.page + 1, meta.pageSize)}
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
