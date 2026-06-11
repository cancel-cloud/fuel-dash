import { createAdminServices, getOCRFunctionId, getDatabaseId, getOCRJobsCollectionId, getReceiptsBucketId, makeRequestId, requireBridgeUser } from "@/lib/server/appwrite";
import type { OCRJob } from "@/lib/types";
import { errorJson, withRequestId } from "@/lib/server/http";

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

  const { id } = await ctx.params;
  const job = await readOwnedJob(id, user.$id);
  if (!job) {
    return errorJson(404, "OCR job not found", requestId);
  }

  const { db, functions } = createAdminServices();
  await db.updateDocument(getDatabaseId(), getOCRJobsCollectionId(), id, {
    status: "pending",
    errorMessage: "",
    lastRequestId: requestId,
  });

  await functions.createExecution(
    getOCRFunctionId(),
    JSON.stringify({
      bucketId: getReceiptsBucketId(),
      $id: job.receiptFileId,
      requestId,
      source: "manual_retry",
    }),
    false,
  );

  return withRequestId({ ok: true }, { status: 200 }, requestId);
}
