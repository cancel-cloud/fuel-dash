import { z } from "zod";
import { makeRequestId, requireBridgeUser, createUserServices } from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

const schema = z.object({
  currentPassword: z.string().trim().min(8),
  newPassword: z.string().trim().min(8).max(128),
});

export async function PATCH(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const bridge = await requireBridgeUser();
  if (!bridge.user || !bridge.jwt) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return errorJson(400, "Invalid password payload", requestId);
  }

  const { account } = createUserServices(bridge.jwt);
  await account.updatePassword(parsed.data.newPassword, parsed.data.currentPassword);

  return withRequestId({ ok: true }, { status: 200 }, requestId);
}
