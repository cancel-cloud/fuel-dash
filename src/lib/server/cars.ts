import "server-only";

import type { Car } from "@/lib/types";
import {
  Query,
  createAdminServices,
  getCarsCollectionId,
  getDatabaseId,
} from "@/lib/server/appwrite";

export async function listCars(ownerUserId: string): Promise<Car[]> {
  const { db } = createAdminServices();
  const response = await db.listDocuments<Car>(getDatabaseId(), getCarsCollectionId(), [
    Query.equal("ownerUserId", ownerUserId),
    Query.orderAsc("brand"),
    Query.limit(200),
  ]);
  return response.documents;
}
