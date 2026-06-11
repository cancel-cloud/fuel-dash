import "server-only";

import { cookies } from "next/headers";
import {
  Account,
  Client,
  Databases,
  Functions,
  ID,
  Permission,
  Query,
  Role,
  Storage,
  type Models,
} from "node-appwrite";

export const BRIDGE_COOKIE_NAME = "fd_session_jwt";

export type BridgeUser = Models.User<Models.Preferences>;

function readEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export function getEndpoint(): string {
  return readEnv("APPWRITE_ENDPOINT", process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT);
}

export function getProjectId(): string {
  return readEnv("APPWRITE_PROJECT_ID", process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID);
}

export function getDatabaseId(): string {
  return readEnv("APPWRITE_DB_ID", process.env.NEXT_PUBLIC_DB_ID);
}

export function getCarsCollectionId(): string {
  return readEnv("APPWRITE_CARS_COLLECTION_ID", process.env.NEXT_PUBLIC_CARS_ID);
}

export function getFuelLogsCollectionId(): string {
  return readEnv("APPWRITE_FUELLOGS_COLLECTION_ID", process.env.NEXT_PUBLIC_FUELLOGS_ID);
}

export function getOCRJobsCollectionId(): string {
  return readEnv("APPWRITE_OCR_JOBS_COLLECTION_ID", process.env.NEXT_PUBLIC_OCR_JOBS_ID);
}

export function getReceiptsBucketId(): string {
  return readEnv("APPWRITE_RECEIPTS_BUCKET_ID", process.env.NEXT_PUBLIC_RECEIPTS_BUCKET);
}

export function getOCRFunctionId(): string {
  return readEnv("APPWRITE_OCR_FUNCTION_ID", process.env.NEXT_PUBLIC_OCR_FUNCTION_ID);
}

export function makeRequestId(fallback?: string | null): string {
  const seeded = fallback ?? undefined;
  if (seeded && seeded.trim()) {
    return seeded;
  }
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function readBridgeJWT(): Promise<string | null> {
  const store = await cookies();
  return store.get(BRIDGE_COOKIE_NAME)?.value ?? null;
}

export function createUserClient(jwt: string): Client {
  return new Client().setEndpoint(getEndpoint()).setProject(getProjectId()).setJWT(jwt);
}

export function createAdminClient(): Client {
  const apiKey = readEnv("APPWRITE_API_KEY");
  return new Client().setEndpoint(getEndpoint()).setProject(getProjectId()).setKey(apiKey);
}

export function createUserServices(jwt: string) {
  const client = createUserClient(jwt);
  return {
    client,
    account: new Account(client),
    db: new Databases(client),
    storage: new Storage(client),
    functions: new Functions(client),
  };
}

export function createAdminServices() {
  const client = createAdminClient();
  return {
    client,
    account: new Account(client),
    db: new Databases(client),
    storage: new Storage(client),
    functions: new Functions(client),
  };
}

export async function requireBridgeUser() {
  const jwt = await readBridgeJWT();
  if (!jwt) {
    return { jwt: null, user: null } as const;
  }
  try {
    const { account } = createUserServices(jwt);
    const user = await account.get();
    return { jwt, user } as const;
  } catch {
    return { jwt: null, user: null } as const;
  }
}

export function userDocumentPermissions(userId: string): string[] {
  return [
    Permission.read(Role.user(userId)),
    Permission.update(Role.user(userId)),
    Permission.delete(Role.user(userId)),
  ];
}

export function userReadPermissions(userId: string): string[] {
  return [Permission.read(Role.user(userId))];
}

export { ID, Permission, Query, Role };
