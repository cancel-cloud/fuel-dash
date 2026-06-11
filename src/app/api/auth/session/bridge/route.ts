import { cookies } from "next/headers";
import { z } from "zod";
import { BRIDGE_COOKIE_NAME, makeRequestId } from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

const schema = z.object({
  jwt: z.string().min(20),
});

export async function POST(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  try {
    const payload = schema.parse(await req.json());
    const store = await cookies();
    store.set(BRIDGE_COOKIE_NAME, payload.jwt, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60,
    });

    return withRequestId({ ok: true }, { status: 200 }, requestId);
  } catch {
    return errorJson(400, "Invalid bridge payload", requestId);
  }
}
