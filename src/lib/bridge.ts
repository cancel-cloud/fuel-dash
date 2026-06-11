"use client";

import { account } from "@/lib/appwrite";

export async function syncBridgeSession(): Promise<void> {
  const jwtResponse = await account.createJWT();
  await fetch("/api/auth/session/bridge", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jwt: jwtResponse.jwt }),
  });
}

export async function clearBridgeSession(): Promise<void> {
  await fetch("/api/auth/session/clear", { method: "POST" });
}
