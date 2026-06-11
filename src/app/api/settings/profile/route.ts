import { z } from "zod";
import { makeRequestId, requireBridgeUser, createUserServices } from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email(),
  currentPassword: z.string().trim().min(8).optional(),
});

export async function PATCH(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const bridge = await requireBridgeUser();
  if (!bridge.user || !bridge.jwt) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return errorJson(400, "Invalid settings payload", requestId);
  }

  const { account } = createUserServices(bridge.jwt);

  if (parsed.data.name !== bridge.user.name) {
    await account.updateName(parsed.data.name);
  }

  if (parsed.data.email !== bridge.user.email) {
    if (!parsed.data.currentPassword) {
      return errorJson(400, "Current password is required to change email", requestId);
    }
    await account.updateEmail(parsed.data.email, parsed.data.currentPassword);
  }

  const user = await account.get();
  return withRequestId(
    {
      user: {
        $id: user.$id,
        name: user.name,
        email: user.email,
      },
    },
    { status: 200 },
    requestId,
  );
}
