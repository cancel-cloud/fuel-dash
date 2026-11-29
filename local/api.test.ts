import { it, expect, beforeEach } from 'vitest';
import { Store } from './store';
import { createSession } from './auth';
import { handleApi } from './api';
let store: Store; let token: string;
beforeEach(()=>{store=new Store(':memory:');store.user({$id:'a',email:'a@test.local',name:'A',password:''});store.user({$id:'b',email:'b@test.local',name:'B',password:''});token=createSession(store,'a');});
const req=(path:string,method='GET',body?:unknown,origin='http://local')=>new Request('http://local/api/'+path,{method,headers:{cookie:`fuel_session=${token}`,origin,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
it('rejects foreign-origin writes and unauthenticated reads',async()=>{
 expect((await handleApi(req('cars','POST',{},'http://evil'),store)).status).toBe(403);
 expect((await handleApi(new Request('http://local/api/cars'),store)).status).toBe(401);
});
it('hides another user car and receipt',async()=>{
 store.put('cars',{$id:'car',ownerUserId:'b',brand:'VW',model:'Golf'});
 store.put('receipts',{$id:'file',ownerUserId:'b',name:'secret'});
 expect((await handleApi(req('cars/car','DELETE'),store)).status).toBe(404);
 expect((await handleApi(req('receipts/file'),store)).status).toBe(404);
});
it('confirms a reviewed job exactly once and keeps corrected values',async()=>{
 store.put('cars',{$id:'car',ownerUserId:'a',brand:'VW',model:'Golf'});
 store.put('jobs',{$id:'job',ownerUserId:'a',carId:'car',receiptFileId:'file',status:'review',parsedPayload:'{}'});
 const fields={action:'keep',stationName:'ARAL',dateIso:'2026-11-29T12:00:00Z',liters:40,pricePerLiter:1.699,priceTotal:67.96,currency:'EUR'};
 expect((await handleApi(req('ocr/jobs/job/resolve','POST',fields),store)).status).toBe(201);
 expect((await handleApi(req('ocr/jobs/job/resolve','POST',{...fields,priceTotal:99}),store)).status).toBe(200);
 expect(store.list('logs','a')).toHaveLength(1);expect(store.list('logs','a')[0].priceTotal).toBe(67.96);
});
it('serializes concurrent confirmations across body reads',async()=>{
 store.put('cars',{$id:'car',ownerUserId:'a',brand:'VW',model:'Golf'});
 store.put('jobs',{$id:'job',ownerUserId:'a',carId:'car',receiptFileId:'file',status:'review'});
 const fields={action:'keep',stationName:'ARAL',dateIso:'2026-11-29T12:00:00Z',liters:40,pricePerLiter:1.699,priceTotal:67.96,currency:'EUR'};
 const responses=await Promise.all([handleApi(req('ocr/jobs/job/resolve','POST',fields),store),handleApi(req('ocr/jobs/job/resolve','POST',fields),store)]);
 expect(responses.map(r=>r.status).sort()).toEqual([200,201]);expect(store.list('logs','a')).toHaveLength(1);
});
it('publishes an upload once even when requests race',async()=>{
 store.put('jobs',{$id:'upload',ownerUserId:'a',carId:'car',receiptFileId:'upload',status:'awaiting_upload',attemptCount:0});
 const {mkdtempSync,rmSync,readFileSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const dir=mkdtempSync(join(tmpdir(),'upload-race-'));process.env.RECEIPTS_PATH=dir;
 const bytes=Buffer.from([137,80,78,71,13,10,26,10,1]);
 const upload=()=>new Request('http://local/api/receipts/upload',{method:'POST',headers:{cookie:`fuel_session=${token}`,origin:'http://local','content-type':'image/png'},body:bytes});
 const responses=await Promise.all([handleApi(upload(),store),handleApi(upload(),store)]);
 expect(responses.map(r=>r.status).sort()).toEqual([201,409]);expect(readFileSync(join(dir,'upload'))).toEqual(bytes);expect(store.get('jobs','upload','a')?.status).toBe('pending');
 delete process.env.RECEIPTS_PATH;rmSync(dir,{recursive:true});
});
it('keeps original review job available until replacement is uploaded',async()=>{
 store.put('jobs',{$id:'old',ownerUserId:'a',carId:'car',receiptFileId:'old',status:'failed'});
 expect((await handleApi(req('ocr/jobs/old/replace','POST',{}),store)).status).toBe(201);
 expect(store.get('jobs','old','a')?.status).toBe('failed');
});
