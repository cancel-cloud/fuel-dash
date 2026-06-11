import { z } from "zod";
import type { OCRJob } from "@/lib/types";
import {
  ID,
  createAdminServices,
  getDatabaseId,
  getOCRJobsCollectionId,
  makeRequestId,
  requireBridgeUser,
  userDocumentPermissions,
} from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

const schema = z.object({
  replacementFileId: z.string().trim().min(1).optional(),
});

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

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return errorJson(400, "Invalid replacement payload", requestId);
  }

  const { id } = await ctx.params;
  const existing = await readOwnedJob(id, user.$id);
  if (!existing) {
    return errorJson(404, "OCR job not found", requestId);
  }

  const { db } = createAdminServices();

  const replacementFileId = parsed.data.replacementFileId ?? ID.unique();

  await db.updateDocument(getDatabaseId(), getOCRJobsCollectionId(), id, {
    status: "replaced",
    supersededByJobId: replacementFileId,
    lastRequestId: requestId,
  });

  const replacement = await db.createDocument<OCRJob>(
    getDatabaseId(),
    getOCRJobsCollectionId(),
    replacementFileId,
    {
      ownerUserId: user.$id,
      carId: existing.carId,
      receiptFileId: replacementFileId,
      status: "pending",
      attemptCount: 0,
      supersededByJobId: "",
      lastRequestId: requestId,
    },
    userDocumentPermissions(user.$id),
  );

  return withRequestId(
    { job: replacement, replacementFileId },
    { status: 201 },
    requestId,
  );
}
