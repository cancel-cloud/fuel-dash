"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { account, uploadReceipt } from "@/lib/client";
import { filtersToSearchParams, type DashboardFilters } from "@/lib/dashboard";
import type { Car, FuelLog } from "@/lib/types";
import { fmtEUR, unique } from "@/lib/utils";
import FiltersBar from "@/components/filters/FiltersBar";
import Protected from "@/components/Protected";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const PricePerLiterChart = dynamic(() => import("@/components/charts/PricePerLiterChart"), {
  ssr: false,
  loading: () => <div className="h-72 animate-pulse rounded bg-neutral-100" />,
});

const SpendChart = dynamic(() => import("@/components/charts/SpendChart"), {
  ssr: false,
  loading: () => <div className="h-80 animate-pulse rounded bg-neutral-100" />,
});

type Summary = {
  total: number;
  ppl: number;
  totalLiters: number;
  liters: number;
  count: number;
  years: number[];
};

type LogsPage = {
  documents: FuelLog[];
  nextCursor: string | null;
  hasMore: boolean;
};

type Props = {
  initialFilters: DashboardFilters;
  initialCars: Car[];
  initialSummary: Summary;
  initialLogsPage: LogsPage;
};

export default function DashboardClient({
  initialFilters,
  initialCars,
  initialSummary,
  initialLogsPage,
}: Props) {
  return (
    <Protected>
      <DashboardInner
        initialFilters={initialFilters}
        initialCars={initialCars}
        initialSummary={initialSummary}
        initialLogsPage={initialLogsPage}
      />
    </Protected>
  );
}

function DashboardInner({
  initialFilters,
  initialCars,
  initialSummary,
  initialLogsPage,
}: Props) {
  const router = useRouter();

  const [filters, setFilters] = useState<DashboardFilters>(initialFilters);
  const [cars, setCars] = useState<Car[]>(initialCars);
  const [summary, setSummary] = useState<Summary>(initialSummary);
  const [logs, setLogs] = useState<FuelLog[]>(initialLogsPage.documents);
  const [nextCursor, setNextCursor] = useState<string | null>(initialLogsPage.nextCursor);
  const [hasMore, setHasMore] = useState<boolean>(initialLogsPage.hasMore);

  const [syncing, setSyncing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyInsight, setBusyInsight] = useState(false);
  const [insight, setInsight] = useState<string | null>(null);

  const [attentionCount, setAttentionCount] = useState(0);
  const alertSignature = useRef("");
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState({ ok: 0, fail: 0 });
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const firstSyncRef = useRef(true);

  const yearOptions = useMemo(() => {
    if (summary.years.length > 0) {
      return summary.years;
    }
    return unique(logs.map((log) => new Date(log.date || log.$createdAt).getUTCFullYear())).sort(
      (a, b) => b - a,
    );
  }, [summary.years, logs]);

  const refreshOcrAlerts = useCallback(async () => {
    const res = await fetch("/api/ocr/jobs?status=attention");
    if (!res.ok) {
      return;
    }

    const body = (await res.json()) as { documents: Array<{ $id: string; status: string }> };
    setAttentionCount(body.documents.length);
    const signature = body.documents.map(j => `${j.$id}:${j.status}`).sort().join("|");
    if (signature === alertSignature.current) return;
    alertSignature.current = signature;
    if (body.documents.length > 0) {
      toast.error(`${body.documents.length} receipt${body.documents.length > 1 ? "s" : ""} need${body.documents.length === 1 ? "s" : ""} your attention.`, {
        id: "ocr-failed-sticky",
        duration: Number.POSITIVE_INFINITY,
        action: {
          label: "Review receipts",
          onClick: () => router.push("/dashboard/ocr-issues"),
        },
      });
    } else {
      toast.dismiss("ocr-failed-sticky");
    }
  }, [router]);

  useEffect(() => {
    account
      .get()
      .then((me) => setCurrentUserId(me.$id))
      .catch(() => setCurrentUserId(null));
  }, []);

  useEffect(() => {
    refreshOcrAlerts().catch(() => {
      // Silent refresh to avoid noisy UX.
    });

    const interval = window.setInterval(() => {
      refreshOcrAlerts().catch(() => {
        // Silent refresh to avoid noisy UX.
      });
    }, 30_000);

    return () => window.clearInterval(interval);
  }, [refreshOcrAlerts]);

  const fetchPrimaryData = useCallback(async (nextFilters: DashboardFilters) => {
    setSyncing(true);
    try {
      const search = filtersToSearchParams(nextFilters).toString();
      const [summaryRes, logsRes] = await Promise.all([
        fetch(`/api/dashboard/summary?${search}`),
        fetch(`/api/logs?${search}&limit=50`),
      ]);

      if (!summaryRes.ok || !logsRes.ok) {
        throw new Error("Failed to refresh dashboard data");
      }

      const summaryBody = (await summaryRes.json()) as { summary: Summary; cars: Car[] };
      const logsBody = (await logsRes.json()) as LogsPage;

      setSummary(summaryBody.summary);
      setCars(summaryBody.cars);
      setLogs(logsBody.documents);
      setNextCursor(logsBody.nextCursor);
      setHasMore(logsBody.hasMore);
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (firstSyncRef.current) {
      firstSyncRef.current = false;
      return;
    }

    const search = filtersToSearchParams(filters).toString();
    router.replace(search ? `/dashboard?${search}` : "/dashboard", { scroll: false });
    fetchPrimaryData(filters).catch((error) => {
      toast.error(error instanceof Error ? error.message : "Failed to refresh dashboard data.");
    });
  }, [filters, fetchPrimaryData, router]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || !nextCursor) {
      return;
    }
    setLoadingMore(true);

    try {
      const search = filtersToSearchParams(filters).toString();
      const res = await fetch(`/api/logs?${search}&limit=50&cursor=${nextCursor}`);
      if (!res.ok) {
        throw new Error("Failed to load more logs");
      }

      const payload = (await res.json()) as LogsPage;
      setLogs((prev) => [...prev, ...payload.documents]);
      setNextCursor(payload.nextCursor);
      setHasMore(payload.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }, [filters, hasMore, loadingMore, nextCursor]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore().catch(() => {
            // Fall back to manual button.
          });
        }
      },
      { rootMargin: "200px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore]);

  async function generateSummary() {
    setBusyInsight(true);
    setInsight(null);
    try {
      const res = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filters, sample: logs.slice(0, 120) }),
      });
      const body = (await res.json()) as { text?: string; error?: string };
      setInsight(body.text ?? body.error ?? "No response");
    } finally {
      setBusyInsight(false);
    }
  }

  function openPicker() {
    fileInputRef.current?.click();
  }

  async function onFilesSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) {
      return;
    }

    if (!filters.carId) {
      toast.error("Choose a car before uploading receipts.");
      return;
    }

    if (!currentUserId) {
      toast.error("Could not validate current user session.");
      return;
    }

    setUploading(true);
    setUploaded({ ok: 0, fail: 0 });

    try {
      for (const file of files) {
        try {
          const jobRes = await fetch("/api/ocr/jobs/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ carId: filters.carId }),
          });

          if (!jobRes.ok) {
            throw new Error("Failed to create OCR job");
          }

          const jobPayload = (await jobRes.json()) as { job: { $id: string } };
          const fileId = jobPayload.job.$id;

          await uploadReceipt(fileId, file);

          setUploaded((prev) => ({ ...prev, ok: prev.ok + 1 }));
        } catch {
          setUploaded((prev) => ({ ...prev, fail: prev.fail + 1 }));
        }
      }
    } finally {
      setUploading(false);
      await Promise.all([fetchPrimaryData(filters), refreshOcrAlerts()]);
    }
  }

  const logRows = logs.map((log) => {
    const date = new Date(log.date || log.$createdAt).toLocaleDateString("de-DE");
    return {
      id: log.$id,
      receiptIds: [...new Set([log.receiptFileId, ...(log.receiptFileIds || [])].filter((id): id is string => Boolean(id)))],
      date,
      station: log.stationName || "Unknown",
      total: fmtEUR(log.priceTotal),
      liters: log.liters ? `${log.liters.toFixed(1)} L` : "-",
      ppl: log.pricePerLiter ? `${log.pricePerLiter.toFixed(3)} €/L` : "-",
    };
  });

  const exportQuery = filtersToSearchParams(filters).toString();

  return (
    <div className="space-y-6">
      {attentionCount > 0 && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <div><strong>{attentionCount} {attentionCount === 1 ? 'receipt needs' : 'receipts need'} your attention</strong><p className="text-sm">Check uncertain values, failed OCR, possible duplicates or unfinished uploads against the saved originals.</p></div>
        <Button asChild variant="outline"><Link href="/dashboard/ocr-issues">Review receipts</Link></Button>
      </div>}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-balance">Overview</h2>
          <p className="text-sm text-neutral-600" aria-live="polite">
            {syncing ? "Refreshing dashboard data…" : `${summary.count} logs in current selection.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/exports/logs.csv?${exportQuery}`}
            className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-neutral-50"
          >
            Export CSV
          </a>
          <a
            href={`/api/exports/receipts.zip?${exportQuery}`}
            className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-neutral-50"
          >
            Download Receipts ZIP
          </a>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            multiple
            className="hidden"
            onChange={onFilesSelected}
          />

          <Button type="button" variant="outline" onClick={openPicker} disabled={uploading}>
            {uploading ? "Uploading…" : "Upload Receipts"}
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard/ocr-issues">Review receipts</Link>
          </Button>
        </div>
      </div>

      <p className="text-sm text-neutral-600" aria-live="polite">
        {uploading
          ? `Uploading… ${uploaded.ok} succeeded, ${uploaded.fail} failed.`
          : uploaded.ok + uploaded.fail > 0
            ? `Upload complete: ${uploaded.ok} succeeded, ${uploaded.fail} failed.`
            : ""}
      </p>

      <FiltersBar
        cars={cars}
        yearOptions={yearOptions}
        value={filters}
        onChange={setFilters}
      />

      <section className="grid gap-4 md:grid-cols-4">
        <Card className="p-4">
          <div className="text-sm text-neutral-500">Total Spent</div>
          <div className="text-2xl font-semibold">{fmtEUR(summary.total)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-sm text-neutral-500">Avg. Price/L</div>
          <div className="text-2xl font-semibold">
            {summary.ppl ? `${summary.ppl.toFixed(3)} €/L` : "-"}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-sm text-neutral-500">Fuel Bought</div>
          <div className="text-2xl font-semibold">
            {summary.totalLiters ? `${summary.totalLiters.toFixed(1)} L` : "-"}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-sm text-neutral-500">Avg. Liters / Fill</div>
          <div className="text-2xl font-semibold">
            {summary.liters ? `${summary.liters.toFixed(1)} L` : "-"}
          </div>
        </Card>
      </section>

      <Card className="p-4">
        <h3 className="mb-3 text-lg font-medium">Price per liter over time</h3>
        <PricePerLiterChart logs={logs} />
      </Card>

      <Card className="p-4">
        <h3 className="mb-3 text-lg font-medium">Spend ({filters.granularity})</h3>
        <SpendChart logs={logs} mode={filters.granularity} />
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-medium">Local summary</h3>
          <Button onClick={generateSummary} disabled={busyInsight}>
            {busyInsight ? "Calculating…" : "Calculate summary"}
          </Button>
        </div>
        {insight ? (
          <pre className="rounded bg-gray-100 p-3 text-sm whitespace-pre-wrap">{insight}</pre>
        ) : (
          <p className="text-sm text-neutral-500">
            Calculate a summary from the fuel logs in your current selection.
          </p>
        )}
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-medium">Receipt Logs</h3>
          <span className="text-sm text-neutral-500">{logs.length} loaded</span>
        </div>

        {logRows.length === 0 ? (
          <p className="text-sm text-neutral-600">No logs found for this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b text-left text-neutral-600">
                  <th className="px-2 py-2 font-medium">Date</th>
                  <th className="px-2 py-2 font-medium">Station</th>
                  <th className="px-2 py-2 font-medium">Liters</th>
                  <th className="px-2 py-2 font-medium">Price/L</th>
                  <th className="px-2 py-2 font-medium">Total</th>
                  <th className="px-2 py-2 font-medium">Original receipt</th>
                </tr>
              </thead>
              <tbody>
                {logRows.map((row) => (
                  <tr key={row.id} className="border-b last:border-none">
                    <td className="px-2 py-2">{row.date}</td>
                    <td className="px-2 py-2 min-w-0 break-words">{row.station}</td>
                    <td className="px-2 py-2">{row.liters}</td>
                    <td className="px-2 py-2">{row.ppl}</td>
                    <td className="px-2 py-2">{row.total}</td>
                    <td className="px-2 py-2"><div className="flex flex-wrap gap-2">{row.receiptIds.map((id, i) => <a key={id} className="underline" href={`/api/receipts/${encodeURIComponent(id)}`} target="_blank" rel="noreferrer">{row.receiptIds.length === 1 ? 'View receipt' : `Receipt ${i + 1}`}</a>)}{row.receiptIds.length === 0 && <span className="text-neutral-500">No image attached</span>}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div ref={sentinelRef} className="h-2 w-full" aria-hidden="true" />

        {hasMore ? (
          <Button type="button" variant="outline" onClick={() => loadMore()} disabled={loadingMore}>
            {loadingMore ? "Loading…" : "Load More"}
          </Button>
        ) : (
          <p className="text-sm text-neutral-500">No more logs.</p>
        )}
      </Card>
    </div>
  );
}
