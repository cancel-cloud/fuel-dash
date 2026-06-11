"use client";

import { Button } from "@/components/ui/button";

export default function DashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="space-y-4 rounded-xl border p-6" role="alert" aria-live="polite">
      <h2 className="text-lg font-semibold">Dashboard failed to load.</h2>
      <p className="text-sm text-neutral-600">
        Try reloading the data. If the issue continues, sign out and sign in again.
      </p>
      <Button onClick={reset} type="button" variant="outline">
        Retry
      </Button>
    </div>
  );
}
