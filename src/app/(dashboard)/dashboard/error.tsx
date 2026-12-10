"use client";

import { useEffect } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/**
 * Dashboard-specific boundary. Without it a slow or failed query (pooler
 * timeout, date mapping error) replaced the page with the generic error screen,
 * which looked like "the dashboard never loads".
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Dashboard] render failed:", error);
  }, [error]);

  return (
    <div className="p-6 max-w-[1440px] mx-auto">
      <Card>
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <div className="flex items-center gap-2 text-destructive">
            <TriangleAlert className="h-5 w-5" />
            <h2 className="text-lg font-semibold">Dashboard could not load</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            The data request took too long or failed. Nothing was lost — retry to reload the
            overview.
          </p>
          <Button onClick={reset} variant="outline" className="gap-2">
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
          {error.digest ? (
            <p className="text-xs text-muted-foreground">Reference: {error.digest}</p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
