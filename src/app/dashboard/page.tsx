import DashboardClient from "@/components/dashboard/DashboardClient";
import { defaultToFirstCar, normalizeFilters } from "@/lib/dashboard";
import { listCars } from "@/lib/server/cars";
import { getDashboardSummary, listLogsPage } from "@/lib/server/fuel";
import { requireBridgeUser } from "@/lib/server/appwrite";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function DashboardPage({ searchParams }: Props) {
  const params = await searchParams;
  const requestedFilters = normalizeFilters({
    carId: typeof params.carId === "string" ? params.carId : null,
    granularity: typeof params.granularity === "string" ? params.granularity : null,
    year: typeof params.year === "string" ? params.year : null,
  });

  const { user } = await requireBridgeUser();

  if (!user) {
    return (
      <DashboardClient
        initialFilters={requestedFilters}
        initialCars={[]}
        initialSummary={{ total: 0, ppl: 0, totalLiters: 0, liters: 0, count: 0, years: [] }}
        initialLogsPage={{ documents: [], nextCursor: null, hasMore: false }}
      />
    );
  }

  const cars = await listCars(user.$id);
  const filters = defaultToFirstCar(
    requestedFilters,
    cars.map((car) => car.$id),
  );
  const [summary, firstPage] = await Promise.all([
    getDashboardSummary(user.$id, filters),
    listLogsPage(user.$id, filters, { limit: 50, cursor: null }),
  ]);

  return (
    <DashboardClient
      initialFilters={filters}
      initialCars={cars}
      initialSummary={summary}
      initialLogsPage={firstPage}
    />
  );
}
