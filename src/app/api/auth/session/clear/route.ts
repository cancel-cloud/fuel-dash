import { cookies } from "next/headers";
import { BRIDGE_COOKIE_NAME, makeRequestId } from "@/lib/server/appwrite";
import { withRequestId } from "@/lib/server/http";

export async function POST(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const store = await cookies();
  store.set(BRIDGE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  return withRequestId({ ok: true }, { status: 200 }, requestId);
}
