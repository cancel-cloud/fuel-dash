import { normalizeFilters } from "@/lib/dashboard";
import { getDashboardSummary } from "@/lib/server/fuel";
import { listCars } from "@/lib/server/cars";
import { makeRequestId, requireBridgeUser } from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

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

  const [summary, cars] = await Promise.all([
    getDashboardSummary(user.$id, filters),
    listCars(user.$id),
  ]);

  return withRequestId({ summary, cars }, { status: 200 }, requestId);
}
