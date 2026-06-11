import { makeRequestId, requireBridgeUser } from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

export async function GET(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const { user } = await requireBridgeUser();
  if (!user) {
    return errorJson(401, "Not authenticated", requestId);
  }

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
