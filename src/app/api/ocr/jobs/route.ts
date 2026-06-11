import { Query, createAdminServices, getDatabaseId, getOCRJobsCollectionId, makeRequestId, requireBridgeUser } from "@/lib/server/appwrite";
import type { OCRJob } from "@/lib/types";
import { errorJson, withRequestId } from "@/lib/server/http";

const STATUS_MAP: Record<string, OCRJob["status"]> = {
  failed: "failed",
  duplicate: "duplicate",
};

export async function GET(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const { user } = await requireBridgeUser();
  if (!user) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const url = new URL(req.url);
  const statusFilter = url.searchParams.get("status") ?? "failed";
  const status = STATUS_MAP[statusFilter] ?? "failed";

  const { db } = createAdminServices();
  const jobs = await db.listDocuments<OCRJob>(getDatabaseId(), getOCRJobsCollectionId(), [
    Query.equal("ownerUserId", user.$id),
    Query.equal("status", status),
    Query.orderDesc("$updatedAt"),
    Query.limit(100),
  ]);

  return withRequestId({ documents: jobs.documents }, { status: 200 }, requestId);
}
