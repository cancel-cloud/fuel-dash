import { z } from "zod";
import { normalizeFilters } from "@/lib/dashboard";
import { listLogsPage } from "@/lib/server/fuel";
import { makeRequestId, requireBridgeUser } from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

const schema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export async function GET(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const { user } = await requireBridgeUser();
  if (!user) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const url = new URL(req.url);
  const filters = normalizeFilters({
    carId: url.searchParams.get("carId"),
    granularity: url.searchParams.get("granularity"),
    year: url.searchParams.get("year"),
  });

  const parsed = schema.safeParse({
    cursor: url.searchParams.get("cursor") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return errorJson(400, "Invalid pagination parameters", requestId);
  }

  const page = await listLogsPage(user.$id, filters, {
    cursor: parsed.data.cursor ?? null,
    limit: parsed.data.limit,
  });

  return withRequestId(page, { status: 200 }, requestId);
}
