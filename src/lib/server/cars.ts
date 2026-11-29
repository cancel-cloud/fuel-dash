import 'server-only';
import type { Car } from '@/lib/types';
import { getStore } from '../../../local/store';
export async function listCars(ownerUserId:string):Promise<Car[]> {
 return getStore().list('cars',ownerUserId).sort((a,b)=>String(a.brand).localeCompare(String(b.brand))) as unknown as Car[];
}
