import test from "node:test";
import assert from "node:assert/strict";

import { totalLiters } from "./compute";
import type { FuelLog } from "./types";

function fuelLog(liters?: number): FuelLog {
  return {
    $id: crypto.randomUUID(),
    $createdAt: "2026-01-01T00:00:00.000Z",
    $updatedAt: "2026-01-01T00:00:00.000Z",
    $permissions: [],
    $databaseId: "db",
    $collectionId: "fuelLogs",
    $sequence: 1,
    ownerUserId: "user-1",
    carId: "car-1",
    liters,
  } as unknown as FuelLog;
}

test("totalLiters sums positive liters and ignores missing values", () => {
  assert.equal(totalLiters([fuelLog(42.5), fuelLog(undefined), fuelLog(18)]), 60.5);
});
