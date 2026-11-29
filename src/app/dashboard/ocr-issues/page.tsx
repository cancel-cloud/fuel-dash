"use client";
import { useEffect, useState } from 'react';
import Protected from '@/components/Protected';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { uploadReceipt } from '@/lib/client';
import type { OCRJob } from '@/lib/types';
import { toast } from 'sonner';

type Proposal={stationName?:string;dateIso?:string|null;liters?:number|null;pricePerLiter?:number|null;priceTotal?:number|null;currency?:string;warnings?:string[]};
export default function Page(){return <Protected><ReviewQueue/></Protected>;}
function ReviewQueue(){
 const [jobs,setJobs]=useState<OCRJob[]>([]);const [status,setStatus]=useState('review');
 async function load(){const r=await fetch(`/api/ocr/jobs?status=${status}`);if(!r.ok)throw Error('Could not load receipts');setJobs((await r.json()).documents);}
 useEffect(()=>{load().catch(e=>toast.error(e.message));const timer=setInterval(()=>load().catch(()=>{}),10000);return()=>clearInterval(timer);},[status]); // eslint-disable-line react-hooks/exhaustive-deps
 return <div className="space-y-6"><header><h1 className="text-2xl font-semibold">Receipt review</h1><p className="text-sm text-neutral-600">Check proposed values against the original. Nothing is added to your fuel logs until you confirm.</p></header><div className="flex flex-wrap gap-2">{['review','awaiting_upload','pending','processing','failed','duplicate','completed'].map(s=><Button key={s} variant={status===s?'default':'outline'} onClick={()=>setStatus(s)}>{s}</Button>)}</div>{jobs.length===0?<Card className="p-6">No receipts in this queue.</Card>:jobs.map(job=><ReviewCard key={job.$id} job={job} onDone={load}/>)}</div>;
}
function ReviewCard({job,onDone}:{job:OCRJob;onDone:()=>Promise<void>}){
 const proposal:Proposal=job.parsedPayload?JSON.parse(job.parsedPayload):{};
 const [draft,setDraft]=useState({stationName:proposal.stationName||'',date:proposal.dateIso?.slice(0,10)||'',liters:proposal.liters?.toString()||'',pricePerLiter:proposal.pricePerLiter?.toString()||'',priceTotal:proposal.priceTotal?.toString()||''});
 const [busy,setBusy]=useState(false);const editable=['review','failed','duplicate'].includes(job.status);
 async function action(name:string,body:unknown={}){
  setBusy(true);try{const res=await fetch(`/api/ocr/jobs/${job.$id}/${name}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await res.json();if(!res.ok)throw Error(data.error||'Request failed');await onDone();toast.success('Receipt updated.');return data;}catch(e){toast.error(e instanceof Error?e.message:'Request failed');return null;}finally{setBusy(false);}
 }
 return <Card className="p-5 space-y-4"><p className="text-sm">{new Date(job.$createdAt).toLocaleString()} · {job.status} · {job.attemptCount} attempts</p><div className="grid gap-5 md:grid-cols-2"><div className="space-y-3"><a href={`/api/receipts/${job.receiptFileId}`} target="_blank" rel="noreferrer" className="underline">Open original receipt</a><object data={`/api/receipts/${job.receiptFileId}`} className="h-96 w-full rounded border" aria-label="Original receipt"><p>Open the original receipt using the link above.</p></object><p className="text-sm text-amber-700">{job.errorMessage||proposal.warnings?.join(' · ')}</p>{job.status==='awaiting_upload'&&<label className="block text-sm">Finish receipt upload<Input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={async e=>{const file=e.target.files?.[0];if(file){try{await uploadReceipt(job.$id,file);await onDone();}catch(err){toast.error(err instanceof Error?err.message:'Upload failed');}}}}/></label>}{editable&&<><Button variant="outline" disabled={busy} onClick={()=>action('retry')}>Retry local OCR</Button><label className="block text-sm">Replace receipt<Input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;const r=await action('replace');if(r){try{await uploadReceipt(r.replacementFileId,file);await onDone();}catch(err){toast.error(err instanceof Error?err.message:'Upload failed');}}}}/></label></>}</div><form className="space-y-3" onSubmit={async e=>{e.preventDefault();await action('resolve',{action:'keep',stationName:draft.stationName,dateIso:draft.date+'T12:00:00.000Z',liters:Number(draft.liters.replace(',','.')),pricePerLiter:Number(draft.pricePerLiter.replace(',','.')),priceTotal:Number(draft.priceTotal.replace(',','.')),currency:'EUR'});}}>{(['stationName','date','liters','pricePerLiter','priceTotal'] as const).map(key=><div key={key}><Label htmlFor={`${job.$id}-${key}`}>{({stationName:'Station',date:'Date',liters:'Litres',pricePerLiter:'Price per litre (€)',priceTotal:'Fuel subtotal (€)'})[key]}</Label><Input id={`${job.$id}-${key}`} type={key==='date'?'date':'text'} inputMode={['liters','pricePerLiter','priceTotal'].includes(key)?'decimal':undefined} required disabled={!editable||busy} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></div>)}{editable&&<Button type="submit" disabled={busy}>Confirm and save fuel log</Button>}{job.status==='duplicate'&&job.duplicateOfFuelLogId&&<Button type="button" variant="outline" disabled={busy} onClick={()=>action('resolve',{action:'merge'})}>Attach receipt to existing log</Button>}</form></div></Card>;
}
