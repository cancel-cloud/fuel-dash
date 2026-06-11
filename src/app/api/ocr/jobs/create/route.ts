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
  carId: z.string().trim().min(1),
});

export async function POST(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const { user } = await requireBridgeUser();
  if (!user) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return errorJson(400, "Invalid OCR job payload", requestId);
  }

  const jobId = ID.unique();
  const { db } = createAdminServices();

  const job = await db.createDocument<OCRJob>(
    getDatabaseId(),
    getOCRJobsCollectionId(),
    jobId,
    {
      ownerUserId: user.$id,
      carId: parsed.data.carId,
      receiptFileId: jobId,
      status: "pending",
      attemptCount: 0,
      lastRequestId: requestId,
    },
    userDocumentPermissions(user.$id),
  );

  return withRequestId({ job }, { status: 201 }, requestId);
}
