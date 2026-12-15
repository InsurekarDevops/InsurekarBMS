/**
 * Route-level skeleton.
 *
 * Every dashboard route shares the same shell (`p-6 max-w-[1440px]`), so a
 * segment can render a shape-correct placeholder while its server component
 * streams. Before this, 44 of 48 pages had no `loading.tsx`, which meant
 * clicking a sidebar item left the previous screen completely frozen.
 */

interface PageSkeletonProps {
  /** `table` for list screens, `cards` for dashboards, `form` for editors. */
  variant?: "table" | "cards" | "form";
  rows?: number;
}

function Bar({ className = "" }: { className?: string }) {
  return <div className={`rounded bg-muted animate-pulse ${className}`} />;
}

export function PageSkeleton({ variant = "table", rows = 8 }: PageSkeletonProps) {
  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6" aria-busy="true">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <Bar className="h-7 w-40" />
          <Bar className="h-4 w-64" />
        </div>
        <Bar className="h-9 w-32" />
      </div>

      {variant === "cards" ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-xl border bg-card p-4 space-y-3">
                <Bar className="h-3.5 w-24" />
                <Bar className="h-7 w-32" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="rounded-xl border bg-card p-4">
                <Bar className="h-4 w-40 mb-4" />
                <Bar className="h-64 w-full" />
              </div>
            ))}
          </div>
        </>
      ) : variant === "form" ? (
        <div className="rounded-xl border bg-card p-6 space-y-5 max-w-3xl">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Bar className="h-3.5 w-28" />
              <Bar className="h-9 w-full" />
            </div>
          ))}
          <Bar className="h-9 w-32" />
        </div>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-3">
            <Bar className="h-9 w-full max-w-sm" />
            <Bar className="h-9 w-full max-w-xs sm:ml-auto" />
          </div>
          <div className="rounded-xl border bg-card p-4 space-y-3">
            {Array.from({ length: rows }).map((_, i) => (
              <Bar key={i} className="h-10 w-full" />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
