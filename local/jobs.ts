import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Store, getStore, receiptDir, type Doc } from './store';
import { parseOcrResult, type OcrResult } from './parser';
export function leaseJob(store:Store,now=Date.now()):Doc|null {
 return store.transaction(()=>{
  const job=store.all('jobs').find(j=>j.status==='pending'||j.status==='processing'&&Number(j.leaseUntil)<now);
  if(!job)return null;
  if(Number(job.attemptCount)>=3){store.put('jobs',{...job,status:'failed',errorMessage:'OCR interrupted repeatedly. Retry or enter values manually.'});return null;}
  return store.put('jobs',{...job,status:'processing',leaseToken:randomUUID(),leaseUntil:now+180000,attemptCount:Number(job.attemptCount||0)+1});
 });
}
export function finishJob(store:Store,leased:Doc,result:OcrResult & {scores?:number[];boxes?:unknown},error?:string) {
 return store.transaction(()=>{
  const current=store.get('jobs',leased.$id,leased.ownerUserId);
  if(!current||current.status!=='processing'||current.leaseToken!==leased.leaseToken)return;
  const proposal=parseOcrResult(result);
  const hashMatches=(l:Doc)=>Boolean(leased.receiptSha256&&(l.receiptSha256===leased.receiptSha256||[l.receiptFileId,...(Array.isArray(l.receiptFileIds)?l.receiptFileIds:[])].filter(Boolean).some(id=>store.get('receipts',String(id),leased.ownerUserId)?.sha256===leased.receiptSha256)));
  const duplicate=store.list('logs',leased.ownerUserId).find(l=>l.carId===leased.carId&&(hashMatches(l)||(proposal.dateIso&&String(l.date).slice(0,10)===proposal.dateIso.slice(0,10)&&proposal.priceTotal&&Math.abs(Number(l.priceTotal)-proposal.priceTotal)<0.02&&proposal.liters&&Math.abs(Number(l.liters)-proposal.liters)<0.05)));
  store.put('jobs',{...current,status:error?'failed':duplicate?'duplicate':'review',leaseUntil:0,parsedPayload:JSON.stringify(proposal),rawOcr:JSON.stringify(result),duplicateOfFuelLogId:duplicate?.$id||'',errorMessage:error||proposal.warnings.join(' · ')});
 });
}
let running=false;
export async function tickJobs(store=getStore()) {
 if(running||!process.env.OCR_URL)return;
 running=true;let job:Doc|null=null;
 try{
  job=leaseJob(store);if(!job)return;
  const receipt=store.get('receipts',String(job.receiptFileId),job.ownerUserId);if(!receipt)throw Error('Receipt file missing');
  const response=await fetch(process.env.OCR_URL+'/ocr',{method:'POST',headers:{'Content-Type':String(receipt.mimeType)},body:readFileSync(join(receiptDir(),receipt.$id)),signal:AbortSignal.timeout(150000)});
  if(!response.ok)throw Error('Local OCR could not process this receipt. Retry or enter values manually.');
  const result=await response.json();finishJob(store,job,result);
 }catch(e){if(job)finishJob(store,job,{lines:[]},e instanceof Error?e.message:'Local OCR failed');}
 finally{running=false;}
}
