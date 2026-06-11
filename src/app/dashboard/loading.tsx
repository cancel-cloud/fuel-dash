export default function DashboardLoading() {
  return (
    <div className="space-y-4" aria-live="polite">
      <div className="h-8 w-44 animate-pulse rounded bg-neutral-200" />
      <div className="grid gap-4 md:grid-cols-3">
        <div className="h-24 animate-pulse rounded-xl bg-neutral-100" />
        <div className="h-24 animate-pulse rounded-xl bg-neutral-100" />
        <div className="h-24 animate-pulse rounded-xl bg-neutral-100" />
      </div>
      <div className="h-64 animate-pulse rounded-xl bg-neutral-100" />
    </div>
  );
}
