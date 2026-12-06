export default function DashboardLoading() {
  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="h-8 w-48 rounded-md bg-muted animate-pulse" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-xl border bg-card p-5 space-y-3"
          >
            <div className="h-3.5 w-24 rounded bg-muted animate-pulse" />
            <div className="h-7 w-32 rounded bg-muted animate-pulse" />
          </div>
        ))}
      </div>
      <div className="h-64 rounded-xl border bg-card p-5 space-y-3">
        <div className="h-4 w-40 rounded bg-muted animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="h-20 rounded-md bg-muted animate-pulse" />
          ))}
        </div>
      </div>
    </div>
  );
}
