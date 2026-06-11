import { normalizeFilters } from "@/lib/dashboard";
import { listAllLogs } from "@/lib/server/fuel";
import { makeRequestId, requireBridgeUser } from "@/lib/server/appwrite";
import { errorJson } from "@/lib/server/http";

function csvEscape(value: unknown): string {
  if (value == null) return "";
  const text = String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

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

  const logs = await listAllLogs(user.$id, filters);

  const rows = [
    [
      "logId",
      "carId",
      "date",
      "stationName",
      "liters",
      "pricePerLiter",
      "priceTotal",
      "currency",
      "receiptFileIds",
      "receiptSha256",
      "dedupeStatus",
      "createdAt",
    ],
    ...logs.map((log) => [
      log.$id,
      log.carId,
      log.date ?? "",
      log.stationName ?? "",
      log.liters ?? "",
      log.pricePerLiter ?? "",
      log.priceTotal ?? "",
      log.currency ?? "",
      (log.receiptFileIds ?? (log.receiptFileId ? [log.receiptFileId] : [])).join("|"),
      log.receiptSha256 ?? "",
      log.dedupeStatus ?? "",
      log.$createdAt,
    ]),
  ];

  const csvBody = `\uFEFF${rows.map((row) => row.map(csvEscape).join(",")).join("\n")}`;
  return new Response(csvBody, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": "attachment; filename=fuel-logs.csv",
      "x-request-id": requestId,
    },
  });
}
