import {it,expect} from 'vitest';
import {Store} from './store';
import {leaseJob,finishJob} from './jobs';
it('leases once, recovers expired work and never overwrites confirmations',()=>{
 const s=new Store(':memory:');s.user({$id:'u',email:'u@test.local',name:'U',password:''});
 s.put('jobs',{$id:'j',ownerUserId:'u',status:'pending',attemptCount:0,carId:'c',receiptFileId:'f'});
 const first=leaseJob(s,100);expect(first?.attemptCount).toBe(1);expect(leaseJob(s,101)).toBeNull();
 const second=leaseJob(s,200000);expect(second?.attemptCount).toBe(2);
 finishJob(s,first!,{lines:['ARAL']});expect(s.get('jobs','j','u')?.status).toBe('processing');
 finishJob(s,second!,{lines:['ARAL']});expect(s.get('jobs','j','u')?.status).toBe('review');
 s.put('jobs',{...s.get('jobs','j','u')!,status:'completed',fuelLogId:'saved'});
 finishJob(s,second!,{lines:['OTHER']});expect(s.get('jobs','j','u')?.fuelLogId).toBe('saved');
});
it('detects imported receipt duplicates through stored file hashes',()=>{
 const s=new Store(':memory:');s.user({$id:'u',email:'u@test.local',name:'U',password:''});
 s.put('receipts',{$id:'original',ownerUserId:'u',sha256:'same'});
 s.put('logs',{$id:'log',ownerUserId:'u',carId:'c',receiptFileId:'original'});
 s.put('jobs',{$id:'j',ownerUserId:'u',carId:'c',receiptFileId:'copy',receiptSha256:'same',status:'pending',attemptCount:0});
 const j=leaseJob(s)!;finishJob(s,j,{lines:[]});expect(s.get('jobs','j','u')?.status).toBe('duplicate');expect(s.get('jobs','j','u')?.duplicateOfFuelLogId).toBe('log');
});
