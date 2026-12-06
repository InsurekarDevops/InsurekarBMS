export default function ActivityLoading() {
  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      <div className="h-8 w-44 rounded-md bg-muted animate-pulse" />
      <div className="rounded-xl border bg-card p-4 space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-9 rounded bg-muted animate-pulse" />
        ))}
      </div>
    </div>
  );
}
