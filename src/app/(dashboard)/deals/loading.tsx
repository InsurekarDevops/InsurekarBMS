export default function DealsLoading() {
  return (
    <div className="px-5 py-4 w-full min-w-0 space-y-6">
      <div className="flex items-center justify-between">
        <div className="h-8 w-36 rounded-md bg-muted animate-pulse" />
        <div className="h-9 w-28 rounded-md bg-muted animate-pulse" />
      </div>
      <div className="rounded-xl border bg-card p-4 space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-10 rounded bg-muted animate-pulse" />
        ))}
      </div>
    </div>
  );
}
