import "server-only";

import { endOfYearISO, startOfYearISO, unique } from "@/lib/utils";
import type { DashboardFilters } from "@/lib/dashboard";
import type { FuelLog } from "@/lib/types";
import {
  Query,
  createAdminServices,
  getDatabaseId,
  getFuelLogsCollectionId,
} from "@/lib/server/appwrite";
import { avgLiters, avgPricePerLiter, totalLiters, totalSpent } from "@/lib/compute";

const PAGE_LIMIT_DEFAULT = 50;

export type LogsPageResult = {
  documents: FuelLog[];
  nextCursor: string | null;
  hasMore: boolean;
};

export function buildLogQueries(
  ownerUserId: string,
  filters: DashboardFilters,
  limit: number,
  cursor?: string | null,
): string[] {
  const query: string[] = [
    Query.equal("ownerUserId", ownerUserId),
    Query.orderDesc("date"),
    Query.limit(Math.max(1, Math.min(limit, 100))),
  ];

  if (filters.carId) {
    query.push(Query.equal("carId", filters.carId));
  }
  if (filters.year !== "all") {
    query.push(Query.greaterThanEqual("date", startOfYearISO(filters.year)));
    query.push(Query.lessThan("date", endOfYearISO(filters.year)));
  }
  if (cursor) {
    query.push(Query.cursorAfter(cursor));
  }

  return query;
}

export async function listLogsPage(
  ownerUserId: string,
  filters: DashboardFilters,
  opts?: { limit?: number; cursor?: string | null },
): Promise<LogsPageResult> {
  const { db } = createAdminServices();
  const dbId = getDatabaseId();
  const logsCol = getFuelLogsCollectionId();
  const limit = opts?.limit ?? PAGE_LIMIT_DEFAULT;
  const cursor = opts?.cursor ?? null;

  const response = await db.listDocuments<FuelLog>(
    dbId,
    logsCol,
    buildLogQueries(ownerUserId, filters, limit + 1, cursor),
  );

  const hasMore = response.documents.length > limit;
  const pageDocs = hasMore ? response.documents.slice(0, limit) : response.documents;
  const nextCursor = hasMore ? pageDocs.at(-1)?.$id ?? null : null;

  return {
    documents: pageDocs,
    nextCursor,
    hasMore,
  };
}

export async function listAllLogs(ownerUserId: string, filters: DashboardFilters): Promise<FuelLog[]> {
  const output: FuelLog[] = [];
  let cursor: string | null = null;

  for (;;) {
    const page = await listLogsPage(ownerUserId, filters, { limit: 100, cursor });
    output.push(...page.documents);
    if (!page.hasMore || !page.nextCursor) {
      break;
    }
    cursor = page.nextCursor;
  }

  return output;
}

export async function getDashboardSummary(ownerUserId: string, filters: DashboardFilters) {
  const logs = await listAllLogs(ownerUserId, filters);
  const years = unique(
    logs.map((log) => new Date(log.date || log.$createdAt).getUTCFullYear()),
  ).sort((a, b) => b - a);

  return {
    total: totalSpent(logs),
    ppl: avgPricePerLiter(logs),
    totalLiters: totalLiters(logs),
    liters: avgLiters(logs),
    count: logs.length,
    years,
  };
}
