"use client";

import { ErrorFallback } from "@/components/shared/ErrorFallback";

/**
 * Root segment boundary: catches render/data errors outside the dashboard
 * shell (sign-in, no-access, legacy links) before Next's default 500 page.
 */
export default function AppError({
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
      description="An unexpected error stopped the page from rendering. Retry, or open the dashboard."
    />
  );
}
