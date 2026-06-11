import { z } from "zod";
import type { Car } from "@/lib/types";
import {
  ID,
  Query,
  createAdminServices,
  getCarsCollectionId,
  getDatabaseId,
  makeRequestId,
  requireBridgeUser,
  userDocumentPermissions,
} from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

const createSchema = z.object({
  brand: z.string().trim().min(1).max(120),
  model: z.string().trim().min(1).max(120),
  nickname: z.string().trim().max(120).optional(),
});

export async function GET(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const { user } = await requireBridgeUser();
  if (!user) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const { db } = createAdminServices();
  const cars = await db.listDocuments<Car>(getDatabaseId(), getCarsCollectionId(), [
    Query.equal("ownerUserId", user.$id),
    Query.orderAsc("brand"),
    Query.limit(200),
  ]);

  return withRequestId({ documents: cars.documents }, { status: 200 }, requestId);
}

export async function POST(req: Request) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const { user } = await requireBridgeUser();
  if (!user) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) {
    return errorJson(400, "Invalid car payload", requestId);
  }

  const { db } = createAdminServices();
  const doc = await db.createDocument<Car>(
    getDatabaseId(),
    getCarsCollectionId(),
    ID.unique(),
    {
      ownerUserId: user.$id,
      brand: parsed.data.brand,
      model: parsed.data.model,
      nickname: parsed.data.nickname ?? "",
    },
    userDocumentPermissions(user.$id),
  );

  return withRequestId({ document: doc }, { status: 201 }, requestId);
}
