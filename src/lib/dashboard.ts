export type Granularity = "month" | "year";
export type YearFilter = number | "all";

export type DashboardFilters = {
  carId: string | null;
  granularity: Granularity;
  year: YearFilter;
};

export const LOGS_PAGE_SIZE = 50;

export type FilterInput = {
  carId?: string | null;
  granularity?: string | null;
  year?: string | number | null;
};

export function normalizeFilters(input: FilterInput): DashboardFilters {
  const rawCarId = input.carId ?? null;
  const rawGranularity = input.granularity ?? "month";
  const rawYear = input.year ?? "all";

  const granularity: Granularity = rawGranularity === "year" ? "year" : "month";

  let year: YearFilter = "all";
  if (typeof rawYear === "number" && Number.isFinite(rawYear)) {
    year = rawYear;
  }
  if (typeof rawYear === "string" && rawYear !== "all") {
    const parsed = Number(rawYear);
    if (Number.isFinite(parsed) && parsed > 1900 && parsed < 3000) {
      year = parsed;
    }
  }

  return {
    carId: rawCarId ? String(rawCarId) : null,
    granularity,
    year,
  };
}

export function defaultToFirstCar(
  filters: DashboardFilters,
  carIds: string[],
): DashboardFilters {
  if (filters.carId || carIds.length === 0) {
    return filters;
  }

  return { ...filters, carId: carIds[0] };
}

export function filtersToSearchParams(filters: DashboardFilters): URLSearchParams {
  const search = new URLSearchParams();
  if (filters.carId) {
    search.set("carId", filters.carId);
  }
  if (filters.granularity !== "month") {
    search.set("granularity", filters.granularity);
  }
  if (filters.year !== "all") {
    search.set("year", String(filters.year));
  }
  return search;
}
