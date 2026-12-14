"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Home, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface ErrorFallbackProps {
  error: Error & { digest?: string };
  reset: () => void;
  /** Page-specific heading, e.g. "Deals could not load". */
  title?: string;
  description?: string;
  /** Where "Back to dashboard" should point. */
  homeHref?: string;
}

/**
 * Shared segment error UI.
 *
 * Every route group renders this instead of Next's default error screen, so a
 * failed query keeps the shell, shows a readable message and offers a retry
 * without losing the user's place.
 */
export function ErrorFallback({
  error,
  reset,
  title = "Something went wrong",
  description = "The page could not load. Your data is safe — retry, or head back to the dashboard.",
  homeHref = "/dashboard",
}: ErrorFallbackProps) {
  useEffect(() => {
    console.error("[Boundary]", title, error);
  }, [error, title]);

  return (
    <div className="mx-auto w-full max-w-[1440px] p-6">
      <Card>
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <div className="flex items-center gap-2 text-destructive">
            <TriangleAlert className="h-5 w-5" />
            <h2 className="text-lg font-semibold">{title}</h2>
          </div>
          <p className="text-sm text-muted-foreground">{description}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={reset} variant="outline" className="gap-2">
              <RefreshCw className="h-4 w-4" />
              Try again
            </Button>
            <Button asChild variant="ghost" className="gap-2">
              <Link href={homeHref}>
                <Home className="h-4 w-4" />
                Back to dashboard
              </Link>
            </Button>
          </div>
          {error.digest ? (
            <p className="text-xs text-muted-foreground">
              Reference: <span className="font-mono">{error.digest}</span>
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
