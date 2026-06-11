import JSZip from "jszip";
import { normalizeFilters } from "@/lib/dashboard";
import { listAllLogs } from "@/lib/server/fuel";
import {
  createAdminServices,
  getReceiptsBucketId,
  makeRequestId,
  requireBridgeUser,
} from "@/lib/server/appwrite";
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
  const { storage } = createAdminServices();

  const zip = new JSZip();
  const manifestRows: string[][] = [["logId", "receiptFileId", "zipPath"]];

  for (const log of logs) {
    const receiptIds = log.receiptFileIds?.length
      ? log.receiptFileIds
      : log.receiptFileId
        ? [log.receiptFileId]
        : [];

    for (const receiptFileId of receiptIds) {
      const ext = "jpg";
      const filename = `receipts/${log.$id}-${receiptFileId}.${ext}`;
      try {
        const bytes = await storage.getFileDownload(
          getReceiptsBucketId(),
          receiptFileId,
        );
        zip.file(filename, Buffer.from(bytes));
        manifestRows.push([log.$id, receiptFileId, filename]);
      } catch {
        manifestRows.push([log.$id, receiptFileId, "missing"]);
      }
    }
  }

  const manifest = manifestRows
    .map((row) => row.map(csvEscape).join(","))
    .join("\n");
  zip.file("manifest.csv", manifest);

  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  const payload = new Uint8Array(buffer);

  return new Response(payload, {
    status: 200,
    headers: {
      "content-type": "application/zip",
      "content-disposition": "attachment; filename=receipts.zip",
      "x-request-id": requestId,
    },
  });
}
