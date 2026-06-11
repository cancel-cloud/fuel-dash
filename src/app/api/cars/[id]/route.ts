import { z } from "zod";
import type { Car, FuelLog } from "@/lib/types";
import {
  Query,
  createAdminServices,
  getCarsCollectionId,
  getDatabaseId,
  getFuelLogsCollectionId,
  makeRequestId,
  requireBridgeUser,
} from "@/lib/server/appwrite";
import { errorJson, withRequestId } from "@/lib/server/http";

const updateSchema = z.object({
  brand: z.string().trim().min(1).max(120),
  model: z.string().trim().min(1).max(120),
  nickname: z.string().trim().max(120).optional(),
});

async function readOwnedCar(carId: string, ownerUserId: string): Promise<Car | null> {
  const { db } = createAdminServices();
  try {
    const doc = await db.getDocument<Car>(getDatabaseId(), getCarsCollectionId(), carId);
    if (doc.ownerUserId !== ownerUserId) {
      return null;
    }
    return doc;
  } catch {
    return null;
  }
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const { user } = await requireBridgeUser();
  if (!user) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const { id } = await ctx.params;
  const existing = await readOwnedCar(id, user.$id);
  if (!existing) {
    return errorJson(404, "Car not found", requestId);
  }

  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) {
    return errorJson(400, "Invalid car payload", requestId);
  }

  const { db } = createAdminServices();
  const updated = await db.updateDocument<Car>(getDatabaseId(), getCarsCollectionId(), id, {
    brand: parsed.data.brand,
    model: parsed.data.model,
    nickname: parsed.data.nickname ?? "",
  });

  return withRequestId({ document: updated }, { status: 200 }, requestId);
}

export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const requestId = makeRequestId(req.headers.get("x-request-id"));
  const { user } = await requireBridgeUser();
  if (!user) {
    return errorJson(401, "Not authenticated", requestId);
  }

  const { id } = await ctx.params;
  const existing = await readOwnedCar(id, user.$id);
  if (!existing) {
    return errorJson(404, "Car not found", requestId);
  }

  const { db } = createAdminServices();
  const logsForCar = await db.listDocuments<FuelLog>(getDatabaseId(), getFuelLogsCollectionId(), [
    Query.equal("ownerUserId", user.$id),
    Query.equal("carId", id),
    Query.limit(1),
  ]);
  if (logsForCar.total > 0) {
    return errorJson(409, "Car has fuel logs; reassign them before deletion", requestId);
  }

  await db.deleteDocument(getDatabaseId(), getCarsCollectionId(), id);
  return withRequestId({ ok: true }, { status: 200 }, requestId);
}
