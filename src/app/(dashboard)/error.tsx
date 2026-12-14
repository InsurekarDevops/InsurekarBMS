"use client";

import { ErrorFallback } from "@/components/shared/ErrorFallback";

/**
 * Covers every route inside `(dashboard)` — clients, deals, HRMS, accounts,
 * tickets, operations, admin. A single failed query now shows a retry card
 * inside the app shell instead of a full-page 500.
 */
export default function DashboardSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorFallback
      error={error}
      reset={reset}
      title="This page could not load"
      description="The data request failed or timed out. Nothing was lost — retry to reload this page."
    />
  );
}
