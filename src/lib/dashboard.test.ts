import assert from "node:assert/strict";
import test from "node:test";

import * as dashboard from "./dashboard.ts";

test("defaults an unfiltered dashboard to the first available car", () => {
  assert.equal(typeof dashboard.defaultToFirstCar, "function");
  const filters = dashboard.normalizeFilters({});

  assert.deepEqual(dashboard.defaultToFirstCar(filters, ["audi-a4", "vw-golf"]), {
    carId: "audi-a4",
    granularity: "month",
    year: "all",
  });
});

test("preserves an explicitly selected car", () => {
  assert.equal(typeof dashboard.defaultToFirstCar, "function");
  const filters = dashboard.normalizeFilters({ carId: "vw-golf" });

  assert.equal(dashboard.defaultToFirstCar(filters, ["audi-a4", "vw-golf"]).carId, "vw-golf");
});
