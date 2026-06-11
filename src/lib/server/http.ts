import "server-only";

import { NextResponse } from "next/server";
import { makeRequestId } from "@/lib/server/appwrite";

export function withRequestId<T>(payload: T, init?: ResponseInit, requestId?: string) {
  const id = makeRequestId(requestId);
  const response = NextResponse.json(payload, init);
  response.headers.set("x-request-id", id);
  return response;
}

export function errorJson(
  status: number,
  message: string,
  requestId?: string,
  extra?: Record<string, unknown>,
) {
  return withRequestId({ error: message, ...(extra ?? {}) }, { status }, requestId);
}
