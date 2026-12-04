export default function DealDetailLoading() {
  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6 animate-pulse">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-4 w-24 rounded bg-muted" />
          <div className="h-7 w-48 rounded bg-muted" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded bg-muted" />
          <div className="h-9 w-28 rounded bg-muted" />
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl border bg-card p-4">
            <div className="h-3 w-24 rounded bg-muted mb-3" />
            <div className="h-6 w-32 rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="h-96 rounded-xl border bg-card" />
    </div>
  );
}
