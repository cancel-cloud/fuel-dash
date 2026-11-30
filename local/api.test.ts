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
it('includes failed, duplicate and incomplete uploads in the owned attention queue',async()=>{
 for(const [id,status] of [['r','review'],['f','failed'],['d','duplicate'],['a','awaiting_upload'],['p','processing'],['c','completed']]) store.put('jobs',{$id:id,ownerUserId:'a',status});
 store.put('jobs',{$id:'private',ownerUserId:'b',status:'failed'});
 const body=await (await handleApi(req('ocr/jobs?status=attention'),store)).json();
 expect(body.documents.map((j:{$id:string})=>j.$id).sort()).toEqual(['a','d','f','r']);
 const finished=await (await handleApi(req('ocr/jobs?status=finished'),store)).json();
 expect(finished.documents.map((j:{$id:string})=>j.$id)).toEqual(['c']);
});
it('serves saved originals with private caching and sandboxed image-viewer styles',async()=>{
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const dir=mkdtempSync(join(tmpdir(),'receipt-view-'));process.env.RECEIPTS_PATH=dir;
 try {
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aA1cAAAAASUVORK5CYII=','base64');writeFileSync(join(dir,'image'),bytes);
  store.put('receipts',{$id:'image',ownerUserId:'a',mimeType:'image/png',name:'test.png'});
  const res=await handleApi(req('receipts/image'),store);expect(res.status).toBe(200);expect(res.headers.get('cache-control')).toBe('private, no-store');expect(res.headers.get('content-security-policy')).toContain("style-src 'unsafe-inline'");expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");expect(res.headers.get('content-security-policy')).toContain('sandbox');expect(Buffer.from(await res.arrayBuffer())).toEqual(bytes);
 } finally {delete process.env.RECEIPTS_PATH;rmSync(dir,{recursive:true});}
});
it('adds preview metadata only from receipts owned by the job owner',async()=>{
 store.put('receipts',{$id:'ours',ownerUserId:'a',mimeType:'image/jpeg',name:'ours.jpg'});
 store.put('receipts',{$id:'theirs',ownerUserId:'b',mimeType:'image/png',name:'private-name.png'});
 store.put('jobs',{$id:'our-job',ownerUserId:'a',receiptFileId:'ours',status:'review'});
 store.put('jobs',{$id:'foreign-reference',ownerUserId:'a',receiptFileId:'theirs',status:'review'});
 const body=await (await handleApi(req('ocr/jobs?status=attention'),store)).json();
 expect(body.documents.find((j:{$id:string})=>j.$id==='our-job')).toMatchObject({receiptMimeType:'image/jpeg',receiptName:'ours.jpg'});
 expect(JSON.stringify(body)).not.toContain('private-name.png');
});
it('exports every owned original including unlinked uploads, without foreign files',async()=>{
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {default:JSZip}=await import('jszip');
 const dir=mkdtempSync(join(tmpdir(),'original-archive-'));process.env.RECEIPTS_PATH=dir;
 try {
  for(const id of ['linked','unlinked','foreign']){writeFileSync(join(dir,id),Buffer.from(id));store.put('receipts',{$id:id,ownerUserId:id==='foreign'?'b':'a',name:id+'.jpg'});}
  store.put('logs',{$id:'l',ownerUserId:'a',carId:'c',receiptFileId:'linked'});
  const res=await handleApi(req('exports/originals.zip?carId=other'),store);expect(res.status).toBe(200);
  const zip=await JSZip.loadAsync(await res.arrayBuffer());expect(Object.keys(zip.files).sort()).toEqual(['linked-linked.jpg','unlinked-unlinked.jpg']);expect(await zip.file('unlinked-unlinked.jpg')!.async('string')).toBe('unlinked');
 } finally {delete process.env.RECEIPTS_PATH;rmSync(dir,{recursive:true});}
});
