"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { storage, Permission, Role, account } from "@/lib/appwrite";
import Protected from "@/components/Protected";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import type { OCRJob } from "@/lib/types";

export default function OCRIssuesPage() {
  return (
    <Protected>
      <OCRIssuesInner />
    </Protected>
  );
}

function OCRIssuesInner() {
  const [status, setStatus] = useState<"failed" | "duplicate">("failed");
  const [jobs, setJobs] = useState<OCRJob[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  async function loadJobs(currentStatus: "failed" | "duplicate") {
    const res = await fetch(`/api/ocr/jobs?status=${currentStatus}`);
    if (!res.ok) {
      throw new Error("Failed to load OCR jobs");
    }
    const body = (await res.json()) as { documents: OCRJob[] };
    setJobs(body.documents);
  }

  useEffect(() => {
    account
      .get()
      .then((me) => setUserId(me.$id))
      .catch(() => setUserId(null));
  }, []);

  useEffect(() => {
    loadJobs(status).catch((error) => {
      toast.error(error instanceof Error ? error.message : "Failed to load OCR issues");
    });
  }, [status]);

  async function retry(jobId: string) {
    setBusyId(jobId);
    try {
      const res = await fetch(`/api/ocr/jobs/${jobId}/retry`, { method: "POST" });
      if (!res.ok) {
        throw new Error("Retry failed");
      }
      toast.success("Retry started.");
      await loadJobs(status);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Retry failed");
    } finally {
      setBusyId(null);
    }
  }

  async function onReplace(jobId: string, file: File) {
    if (!userId) {
      toast.error("User session missing.");
      return;
    }

    setBusyId(jobId);
    try {
      const prepareRes = await fetch(`/api/ocr/jobs/${jobId}/replace`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!prepareRes.ok) {
        throw new Error("Failed to prepare replacement job");
      }

      const prepared = (await prepareRes.json()) as { replacementFileId: string };
      await storage.createFile(
        process.env.NEXT_PUBLIC_RECEIPTS_BUCKET!,
        prepared.replacementFileId,
        file,
        [
          Permission.read(Role.user(userId)),
          Permission.update(Role.user(userId)),
          Permission.delete(Role.user(userId)),
        ],
      );
      toast.success("Replacement uploaded.");
      await loadJobs(status);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Replace failed");
    } finally {
      setBusyId(null);
    }
  }

  async function resolve(jobId: string, action: "merge" | "keep") {
    setBusyId(jobId);
    try {
      const res = await fetch(`/api/ocr/jobs/${jobId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        throw new Error("Resolve failed");
      }
      toast.success(action === "merge" ? "Merged duplicate." : "Kept as new log.");
      await loadJobs(status);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Resolve failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-balance">OCR Issues</h1>
        <p className="text-sm text-neutral-600">
          Inspect failed or duplicate OCR jobs, retry parsing, or replace image uploads.
        </p>
      </header>

      <div className="flex gap-2">
        <Button
          type="button"
          variant={status === "failed" ? "default" : "outline"}
          onClick={() => setStatus("failed")}
        >
          Failed
        </Button>
        <Button
          type="button"
          variant={status === "duplicate" ? "default" : "outline"}
          onClick={() => setStatus("duplicate")}
        >
          Suspected Duplicates
        </Button>
      </div>

      {jobs.length === 0 ? (
        <Card className="p-6">
          <p className="text-sm text-neutral-600">No jobs in this queue.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <Card key={job.$id} className="p-5 space-y-3">
              <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="font-medium">Job {job.$id}</p>
                  <p className="text-sm text-neutral-600">
                    Status: {job.status} · Attempts: {job.attemptCount}
                  </p>
                </div>
                <p className="text-xs text-neutral-500">Request ID: {job.lastRequestId || "-"}</p>
              </div>

              <div className="grid gap-4 md:grid-cols-[220px,1fr]">
                <Image
                  src={`/api/receipts/${job.receiptFileId}`}
                  alt={`Receipt preview for job ${job.$id}`}
                  width={440}
                  height={320}
                  unoptimized
                  className="h-52 w-full rounded-md border object-cover"
                />

                <div className="space-y-3">
                  <p className="text-sm text-neutral-700 break-words">
                    {job.errorMessage || "No error message captured."}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busyId === job.$id}
                      onClick={() => retry(job.$id)}
                    >
                      Retry
                    </Button>

                    <label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-2 text-sm font-medium hover:bg-neutral-50">
                      Replace Image
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (!file) return;
                          onReplace(job.$id, file).catch(() => {
                            // handled in onReplace
                          });
                        }}
                      />
                    </label>

                    {status === "duplicate" ? (
                      <>
                        <Button
                          type="button"
                          disabled={busyId === job.$id}
                          onClick={() => resolve(job.$id, "merge")}
                        >
                          Merge
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busyId === job.$id}
                          onClick={() => resolve(job.$id, "keep")}
                        >
                          Keep
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
