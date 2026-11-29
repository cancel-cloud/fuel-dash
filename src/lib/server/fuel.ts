import 'server-only';
import { getStore } from '../../../local/store';
import { logsFor, summaryFor } from '../../../local/api';
import { filtersToSearchParams, type DashboardFilters } from '@/lib/dashboard';
import type { FuelLog } from '@/lib/types';
export async function listAllLogs(owner:string,filters:DashboardFilters):Promise<FuelLog[]> {
 return logsFor(getStore(),owner,new URL('http://local/?'+filtersToSearchParams(filters))) as unknown as FuelLog[];
}
export async function listLogsPage(owner:string,filters:DashboardFilters,opts?:{limit?:number;cursor?:string|null}) {
 const logs=await listAllLogs(owner,filters);const limit=opts?.limit||50;const start=opts?.cursor?logs.findIndex(l=>l.$id===opts.cursor)+1:0;
 const documents=logs.slice(start,start+limit);const hasMore=start+limit<logs.length;
 return {documents,hasMore,nextCursor:hasMore?documents.at(-1)?.$id||null:null};
}
export async function getDashboardSummary(owner:string,filters:DashboardFilters) {
 return summaryFor(logsFor(getStore(),owner,new URL('http://local/?'+filtersToSearchParams(filters))));
}
