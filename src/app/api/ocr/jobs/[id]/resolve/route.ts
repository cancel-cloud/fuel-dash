import { z } from "zod";
import type { FuelLog, OCRJob } from "@/lib/types";
import {
  ID,
  createAdminServices,
  getDatabaseId,
  getFuelLogsCollectionId,
  getOCRJobsCollectionId,
  makeRequestId,
  requireBridgeUser,
  userDocumentPermissions,
} from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

const schema = z.object({
  action: z.enum(["merge", "keep"]),
  primaryLogId: z.string().optional(),
});

type ParsedPayload = {
  stationName?: string;
  dateIso?: string;
  liters?: number | null;
  priceTotal?: number | null;
  pricePerLiter?: number | null;
  currency?: string | null;
};

async function readOwnedJob(jobId: string, ownerUserId: string) {
  const { db } = createAdminServices();
  try {
    const doc = await db.getDocument<OCRJob>(getDatabaseId(), getOCRJobsCollectionId(), jobId);
    if (doc.ownerUserId !== ownerUserId) {
      return null;
    }
    return doc;
  } catch {
    return null;
  }
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const { user } = await requireBridgeUser();
  if (!user) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const parsedBody = schema.safeParse(await req.json());
  if (!parsedBody.success) {
    return errorJson(400, "Invalid resolve payload", requestId);
  }

  const { id } = await ctx.params;
  const job = await readOwnedJob(id, user.$id);
  if (!job) {
    return errorJson(404, "OCR job not found", requestId);
  }

  const { db } = createAdminServices();
  if (parsedBody.data.action === "merge") {
    const primaryId = parsedBody.data.primaryLogId || job.duplicateOfFuelLogId;
    if (!primaryId) {
      return errorJson(400, "Missing primary log for merge", requestId);
    }

    const primary = await db.getDocument<FuelLog>(getDatabaseId(), getFuelLogsCollectionId(), primaryId);
    if (primary.ownerUserId !== user.$id) {
      return errorJson(404, "Primary log not found", requestId);
    }

    const existingReceiptIds = primary.receiptFileIds?.length
      ? primary.receiptFileIds
      : primary.receiptFileId
        ? [primary.receiptFileId]
        : [];

    const mergedReceiptIds = Array.from(new Set([...existingReceiptIds, job.receiptFileId]));

    await db.updateDocument(getDatabaseId(), getFuelLogsCollectionId(), primary.$id, {
      receiptFileIds: mergedReceiptIds,
      dedupeStatus: "merged",
    });

    await db.updateDocument(getDatabaseId(), getOCRJobsCollectionId(), job.$id, {
      status: "resolved_merged",
      fuelLogId: primary.$id,
      lastRequestId: requestId,
    });

    return withRequestId({ ok: true, mode: "merged" }, { status: 200 }, requestId);
  }

  const payload: ParsedPayload | null = job.parsedPayload ? JSON.parse(job.parsedPayload) : null;
  if (!payload) {
    return errorJson(400, "Job has no parsed payload to keep", requestId);
  }

  const newLog = await db.createDocument<FuelLog>(
    getDatabaseId(),
    getFuelLogsCollectionId(),
    ID.unique(),
    {
      ownerUserId: user.$id,
      carId: job.carId,
      date: payload.dateIso ?? new Date().toISOString(),
      liters: payload.liters ?? null,
      priceTotal: payload.priceTotal ?? null,
      pricePerLiter: payload.pricePerLiter ?? null,
      stationName: payload.stationName ?? "Unknown",
      currency: payload.currency ?? "EUR",
      receiptFileId: job.receiptFileId,
      receiptFileIds: [job.receiptFileId],
      receiptSha256: job.receiptSha256 ?? "",
      dedupeStatus: "kept",
      aiParsed: true,
    },
    userDocumentPermissions(user.$id),
  );

  await db.updateDocument(getDatabaseId(), getOCRJobsCollectionId(), job.$id, {
    status: "resolved_kept",
    fuelLogId: newLog.$id,
    lastRequestId: requestId,
  });

  return withRequestId({ ok: true, mode: "kept", log: newLog }, { status: 201 }, requestId);
}
