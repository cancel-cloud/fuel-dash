import { createUserServices, getReceiptsBucketId, makeRequestId, requireBridgeUser } from "@/lib/server/appwrite";
import { errorJson } from "@/lib/server/http";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ fileId: string }> },
) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const bridge = await requireBridgeUser();
  if (!bridge.user || !bridge.jwt) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const { fileId } = await ctx.params;
  const { storage } = createUserServices(bridge.jwt);

  try {
    const [meta, bytes] = await Promise.all([
      storage.getFile(getReceiptsBucketId(), fileId),
      storage.getFileDownload(getReceiptsBucketId(), fileId),
    ]);

    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: {
        "content-type": meta.mimeType || "application/octet-stream",
        "cache-control": "private, max-age=60",
        "x-request-id": requestId,
      },
    });
  } catch {
    return errorJson(404, "Receipt not found", requestId);
  }
}
