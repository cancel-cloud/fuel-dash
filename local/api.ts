import { matchesReceiptQueue } from './receipt-review';
import packageInfo from '../package.json';
const { version } = packageInfo;
import { publishBlob } from './files';
import { randomUUID, createHash } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';
import { z } from 'zod';
import { Store, getStore, receiptDir, type Doc } from './store';
import { SESSION_COOKIE, sessionUser, safeUser, createSession, verifyPassword, hashPassword, tokenHash, allowLogin } from './auth';

const json = (body: unknown, status=200, headers?: HeadersInit) => Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
class ApiError extends Error { constructor(public status:number,message:string){super(message);} }
function fail(status:number,message:string):never { throw new ApiError(status,message); }
const carSchema = z.object({brand:z.string().trim().min(1).max(120),model:z.string().trim().min(1).max(120),nickname:z.string().trim().max(120).optional()});
const fieldsSchema = z.object({stationName:z.string().trim().min(1).max(200),dateIso:z.string().datetime({offset:true}),liters:z.number().positive().max(2000),pricePerLiter:z.number().positive().max(100),priceTotal:z.number().positive().max(10000),currency:z.literal('EUR')});
export function tokenFrom(req: Request) { return req.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(SESSION_COOKIE+'='))?.slice(SESSION_COOKIE.length+1) || ''; }
export function logsFor(store: Store, owner:string, url:URL) {
 const car=url.searchParams.get('carId');const year=url.searchParams.get('year');
 return store.list('logs',owner).filter(d=>(!car||d.carId===car)&&(!year||year==='all'||String(d.date||d.$createdAt).slice(0,4)===year)).sort((a,b)=>String(b.date||b.$createdAt).localeCompare(String(a.date||a.$createdAt)) || b.$id.localeCompare(a.$id));
}
export function summaryFor(logs:Doc[]) {
 const spentCents=logs.reduce((n,l)=>n+Math.round(Number(l.priceTotal||0)*100),0);
 const milliliters=logs.reduce((n,l)=>n+Math.round(Number(l.liters||0)*1000),0);
 const valid=logs.map(l=>Number(l.pricePerLiter)).filter(n=>Number.isFinite(n)&&n>0);
 return {total:spentCents/100,ppl:valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:0,totalLiters:milliliters/1000,liters:logs.length?milliliters/1000/logs.length:0,count:logs.length,years:[...new Set(logs.map(l=>new Date(String(l.date||l.$createdAt)).getUTCFullYear()))].sort((a,b)=>b-a)};
}
function owned(store:Store,kind:Parameters<Store['get']>[0],id:string,owner:string) { return store.get(kind,id,owner)||fail(404,'Not found'); }
async function bounded(req:Request,max=1024*1024) {
 if (Number(req.headers.get('content-length'))>max) fail(413,'Upload too large');
 const reader=req.body?.getReader();const parts:Uint8Array[]=[];let size=0;
 if(reader) while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();fail(413,'Upload too large');}parts.push(value);}
 return Buffer.concat(parts);
}
export async function handleApi(req:Request,store=getStore()):Promise<Response> {
 try {
 const url=new URL(req.url);const path=decodeURIComponent(url.pathname.replace(/^\/api\//,'')).split('/'); const method=req.method;
 const token=tokenFrom(req);
 if(!['GET','HEAD','OPTIONS'].includes(method)) {
  const origin=req.headers.get('origin');const expected=process.env.APP_ORIGIN||url.origin;
  if(origin!==expected) fail(403,'Invalid request origin');
 }
 const body=async()=>JSON.parse((await bounded(req)).toString()||'{}');
 const cookie=(value:string,age:number)=>`${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.COOKIE_SECURE==='true'?'; Secure':''}`;
 if(path.join('/')==='health'&&method==='GET') {store.db.prepare('SELECT 1').get();return json({ok:true,version,revision:process.env.APP_REVISION||'development'});}
 if(path.join('/')==='auth/login'&&method==='POST') {
  const data=z.object({email:z.string().email().max(200),password:z.string().min(1).max(128)}).parse(await body());
  if(!allowLogin(store,data.email.toLowerCase())) fail(429,'Too many attempts. Try again in ten minutes.');
  const user=store.findUser(data.email);const ok=await verifyPassword(data.password,user?.password||'');
  if(!user||!ok) fail(401,'Invalid email or password');
  store.db.prepare('DELETE FROM login_attempts WHERE key=?').run(data.email.toLowerCase());
  return json({user:safeUser(user)},200,{'Set-Cookie':cookie(createSession(store,user.$id),604800)});
 }
 const user=sessionUser(store,token);if(!user) fail(401,'Not authenticated');const owner=user.$id;
 if(path.join('/')==='auth/me'&&method==='GET') return json({user});
 if(path[0]==='auth'&&path[1]==='logout'&&method==='POST') {
  const data=await body(); if(data.all) store.db.prepare('DELETE FROM sessions WHERE user_id=?').run(owner);
  else store.db.prepare('DELETE FROM sessions WHERE hash=?').run(tokenHash(token));
  return json({ok:true},200,{'Set-Cookie':cookie('',0)});
 }
 if(path[0]==='settings'&&method==='PATCH') {
  const existing=store.findUser(user.email)!;const data=await body();
  if(path[1]==='password') {
   if(typeof data.currentPassword!=='string'||!await verifyPassword(data.currentPassword,existing.password)) fail(400,'Current password is incorrect');
   const password=await hashPassword(z.string().min(12).max(128).parse(data.newPassword));
   store.transaction(()=>{store.user({...existing,password});store.db.prepare('DELETE FROM sessions WHERE user_id=? AND hash<>?').run(owner,tokenHash(token));});
   return json({ok:true});
  }
  if(path[1]==='profile') {
   const fields=z.object({name:z.string().trim().min(1).max(120),email:z.string().email().max(200)}).parse(data);
   if(fields.email.toLowerCase()!==user.email.toLowerCase() && (typeof data.currentPassword!=='string'||!await verifyPassword(data.currentPassword,existing.password))) fail(400,'Current password required to change email');
   const duplicate=store.findUser(fields.email);if(duplicate&&duplicate.$id!==owner) fail(409,'Email already in use');
   store.user({...existing,...fields});return json({user:{...user,...fields}});
  }
 }
 if(path[0]==='cars') {
  if(path.length===1&&method==='GET') return json({documents:store.list('cars',owner).sort((a,b)=>String(a.brand).localeCompare(String(b.brand)))});
  if(path.length===1&&method==='POST') return json({document:store.put('cars',{...carSchema.parse(await body()),ownerUserId:owner})},201);
  const car=owned(store,'cars',path[1],owner);
  if(method==='PATCH') return json({document:store.put('cars',{...car,...carSchema.parse(await body())})});
  if(method==='DELETE') {
   if([...store.list('logs',owner),...store.list('jobs',owner)].some(l=>l.carId===car.$id)) fail(409,'Car has logs or receipt jobs');
   store.remove('cars',car.$id,owner);return json({ok:true});
  }
 }
 if(path.join('/')==='logs'&&method==='GET') {
  const logs=logsFor(store,owner,url);const limit=Math.max(1,Math.min(Number(url.searchParams.get('limit'))||50,100));
  const cursor=url.searchParams.get('cursor');const index=cursor?logs.findIndex(l=>l.$id===cursor)+1:0;
  const documents=logs.slice(index,index+limit);const hasMore=index+limit<logs.length;
  return json({documents,nextCursor:hasMore?documents.at(-1)?.$id:null,hasMore});
 }
 if(path.join('/')==='dashboard/summary') return json({summary:summaryFor(logsFor(store,owner,url)),cars:store.list('cars',owner)});
 if(path[0]==='receipts'&&path[1]) {
  if(!/^[\w.-]+$/.test(path[1])||path[1]==='.'||path[1]==='..') fail(404,'Not found');
  if(method==='GET') {
   const receipt=owned(store,'receipts',path[1],owner);
   return new Response(readFileSync(join(receiptDir(),receipt.$id)),{headers:{'Content-Type':String(receipt.mimeType),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox",'Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(String(receipt.name))}`}});
  }
  if(method==='POST') {
   const job=owned(store,'jobs',path[1],owner);if(job.status!=='awaiting_upload') fail(409,'Job already has an upload');
   const bytes=await bounded(req,20*1024*1024);const type=req.headers.get('content-type')?.split(';')[0]||'';
   const recognized=bytes.subarray(0,5).toString()==='%PDF-'?'application/pdf':bytes[0]===0xff&&bytes[1]===0xd8?'image/jpeg':bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'?'image/webp':'';
   if(!recognized||recognized!==type) fail(400,'Use a valid JPEG, PNG, WebP or PDF');
   const hash=createHash('sha256').update(bytes).digest('hex');
   return store.transaction(()=>{
    const current=owned(store,'jobs',path[1],owner);
    if(current.status!=='awaiting_upload') fail(409,'Job already has an upload');
    const replaced=current.replacesJobId?owned(store,'jobs',String(current.replacesJobId),owner):null;
    if(replaced&&['processing','completed','resolved_merged','resolved_kept','replaced'].includes(String(replaced.status))) fail(409,'Original job can no longer be replaced');
    mkdirSync(receiptDir(),{recursive:true});publishBlob(join(receiptDir(),current.$id),bytes);
    store.put('receipts',{$id:current.$id,ownerUserId:owner,mimeType:type,name:decodeURIComponent(req.headers.get('x-file-name')||'receipt').slice(0,240),size:bytes.length,sha256:hash});
    store.put('jobs',{...current,status:'pending',receiptSha256:hash});
    if(replaced)store.put('jobs',{...replaced,status:'replaced',supersededByJobId:current.$id});
    return json({ok:true},201);
   });
  }
 }
 if(path[0]==='ocr'&&path[1]==='jobs') {
  if(path.length===2&&method==='GET') {
   const status=url.searchParams.get('status');return json({documents:store.list('jobs',owner).filter(j=>matchesReceiptQueue(String(j.status),status)).sort((a,b)=>String(b.$createdAt).localeCompare(String(a.$createdAt))).map(job=>{const receipt=store.get('receipts',String(job.receiptFileId),owner);return {...job,receiptMimeType:receipt?.mimeType||'',receiptName:receipt?.name||''};})});
  }
  if(path[2]==='create'&&method==='POST') {
   const data=z.object({carId:z.string().min(1)}).parse(await body());owned(store,'cars',data.carId,owner);
   const id=randomUUID();return json({job:store.put('jobs',{$id:id,ownerUserId:owner,carId:data.carId,receiptFileId:id,status:'awaiting_upload',attemptCount:0})},201);
  }
  const job=owned(store,'jobs',path[2],owner);
  if(path[3]==='retry'&&method==='POST') {
   if(!['failed','review','duplicate'].includes(String(job.status))) fail(409,'Job cannot be retried');
   owned(store,'receipts',String(job.receiptFileId),owner);
   store.put('jobs',{...job,status:'pending',attemptCount:0,errorMessage:'',leaseUntil:0});return json({ok:true});
  }
  if(path[3]==='replace'&&method==='POST') {
   if(['processing','completed','resolved_merged','resolved_kept','replaced'].includes(String(job.status))) fail(409,'Job cannot be replaced');
   const id=randomUUID();store.put('jobs',{$id:id,ownerUserId:owner,carId:job.carId,receiptFileId:id,status:'awaiting_upload',attemptCount:0,replacesJobId:job.$id});return json({replacementFileId:id},201);
  }
  if(path[3]==='resolve'&&method==='POST') {
   const data=await body();
   return store.transaction(()=>{
    const current=owned(store,'jobs',path[2],owner);
    if(['completed','resolved_kept','resolved_merged'].includes(String(current.status))) return json({ok:true,log:current.fuelLogId});
    if(!['review','duplicate','failed'].includes(String(current.status))) fail(409,'Job is not ready for review');
    if(data.action==='merge') {
     const primary=owned(store,'logs',String(data.primaryLogId||current.duplicateOfFuelLogId),owner);
     if(primary.carId!==current.carId) fail(400,'Duplicate belongs to a different car');
     store.put('logs',{...primary,receiptFileIds:[...new Set([...(Array.isArray(primary.receiptFileIds)?primary.receiptFileIds:[primary.receiptFileId].filter(Boolean)),current.receiptFileId])],dedupeStatus:'merged'});
     store.put('jobs',{...current,status:'resolved_merged',fuelLogId:primary.$id});
     return json({ok:true});
    }
    const fields=fieldsSchema.parse(data);owned(store,'cars',String(current.carId),owner);
    const doc=store.put('logs',{ownerUserId:owner,carId:current.carId,date:fields.dateIso,stationName:fields.stationName,currency:fields.currency,liters:Math.round(fields.liters*1000)/1000,pricePerLiter:Math.round(fields.pricePerLiter*1000)/1000,priceTotal:Math.round(fields.priceTotal*100)/100,litersMl:Math.round(fields.liters*1000),unitPriceMilli:Math.round(fields.pricePerLiter*1000),totalCents:Math.round(fields.priceTotal*100),receiptFileId:current.receiptFileId,receiptFileIds:[current.receiptFileId],receiptSha256:current.receiptSha256||'',dedupeStatus:current.status==='duplicate'?'kept':'none',aiParsed:false});
    store.put('jobs',{...current,status:'completed',fuelLogId:doc.$id,confirmedPayload:JSON.stringify(fields)});
    return json({ok:true,log:doc},201);
   });
  }
 }
 if(path.join('/')==='insights'&&method==='POST') {
  const data=await body();const filters=data.filters||{};const target=new URL(url);for(const k of ['carId','year']) if(filters[k]) target.searchParams.set(k,String(filters[k]));
  const logs=logsFor(store,owner,target);const s=summaryFor(logs);const stations=new Map<string,number>();for(const l of logs){const name=String(l.stationName||'Unknown');stations.set(name,(stations.get(name)||0)+1);}
  const top=[...stations].sort((a,b)=>b[1]-a[1])[0];return json({text:`${s.count} fuel logs: €${s.total.toFixed(2)} spent on ${s.totalLiters.toFixed(2)} L. Average unit price: €${s.ppl.toFixed(3)}/L.${top?` Most visited station: ${top[0]} (${top[1]} visits).`:''}`});
 }
 if(path[0]==='exports'&&method==='GET') {
  const logs=logsFor(store,owner,url);
  if(path[1]==='logs.csv') {
   const keys=['date','stationName','liters','pricePerLiter','priceTotal','currency'];
   const cell=(v:unknown)=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';
   return new Response([keys.join(','),...logs.map(l=>keys.map(k=>cell(l[k])).join(','))].join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="fuel-logs.csv"','Cache-Control':'no-store'}});
  }
  if(path[1]==='receipts.zip'||path[1]==='originals.zip') {
   const zip=new JSZip();const ids=new Set(path[1]==='originals.zip'?store.list('receipts',owner).map(r=>r.$id):logs.flatMap(l=>Array.isArray(l.receiptFileIds)&&l.receiptFileIds.length?l.receiptFileIds:[l.receiptFileId]).filter(Boolean));
   for(const id of ids){const r=owned(store,'receipts',String(id),owner);zip.file(r.$id+'-'+String(r.name).replace(/[^\w.\-]/g,'_'),readFileSync(join(receiptDir(),r.$id)));}
   return new Response(new Uint8Array(await zip.generateAsync({type:'nodebuffer'})),{headers:{'Content-Type':'application/zip','Content-Disposition':`attachment; filename="${path[1]==='originals.zip'?'all-original-receipts':'receipts'}.zip"`,'Cache-Control':'no-store'}});
  }
 }
 return json({error:'Not found'},404);
 } catch(e) {
  if(e instanceof ApiError) return json({error:e.message},e.status);
  if(e instanceof z.ZodError||e instanceof SyntaxError) return json({error:'Invalid input'},400);
  console.error('Local API error',e instanceof Error?e.message:'unknown');return json({error:'Request failed'},500);
 }
}
