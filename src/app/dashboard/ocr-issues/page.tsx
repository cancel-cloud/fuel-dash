"use client";
import { useEffect, useState } from 'react';
import Image from 'next/image';
import Protected from '@/components/Protected';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { uploadReceipt } from '@/lib/client';
import { formatReceiptReading, receiptFieldLabels, receiptQueueLabels, type ReceiptConflict } from '@/lib/receipt-review';
import type { OCRJob } from '@/lib/types';
import { toast } from 'sonner';

type Proposal = { stationName?: string; dateIso?: string | null; liters?: number | null; pricePerLiter?: number | null; priceTotal?: number | null; warnings?: string[]; conflicts?: ReceiptConflict[] };
export default function Page() { return <Protected><ReviewQueue /></Protected>; }
function ReviewQueue() {
  const [jobs, setJobs] = useState<OCRJob[]>([]);
  const [status, setStatus] = useState('attention');
  async function load() {
    const r = await fetch(`/api/ocr/jobs?status=${status}`);
    if (!r.ok) throw Error('Could not load receipts');
    setJobs((await r.json()).documents);
  }
  useEffect(() => {
    load().catch(e => toast.error(e.message));
    const timer = setInterval(() => load().catch(() => {}), 10000);
    return () => clearInterval(timer);
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="space-y-6">
    <header>
      <h1 className="text-2xl font-semibold">Receipt review</h1>
      <p className="text-sm text-neutral-600">Check proposed values against the saved original. Nothing is added to your fuel logs until you confirm. Original images stay saved after confirmation or replacement.</p>
      <Button asChild variant="outline" className="mt-3"><a href="/api/exports/originals.zip">Download all saved originals</a></Button>
    </header>
    <div className="flex flex-wrap gap-2" aria-label="Receipt queues">
      {['attention', 'review', 'awaiting_upload', 'pending', 'processing', 'failed', 'duplicate', 'finished', 'replaced'].map(s => <Button key={s} aria-pressed={status === s} variant={status === s ? 'default' : 'outline'} onClick={() => setStatus(s)}>{receiptQueueLabels[s]}</Button>)}
    </div>
    <p role="status" className="text-sm text-neutral-600">{jobs.length} {jobs.length === 1 ? 'receipt' : 'receipts'} · {receiptQueueLabels[status]}</p>
    {jobs.length === 0 ? <Card className="p-6">No receipts in this queue.</Card> : jobs.map(job => <ReviewCard key={`${job.$id}:${job.status}:${job.$updatedAt}`} job={job} onDone={load} />)}
  </div>;
}
function ReviewCard({ job, onDone }: { job: OCRJob; onDone: () => Promise<void> }) {
  const proposal: Proposal = job.parsedPayload ? JSON.parse(job.parsedPayload) : {};
  const editable = ['review', 'failed', 'duplicate'].includes(job.status);
  const values: Proposal = !editable && job.confirmedPayload ? JSON.parse(job.confirmedPayload) : proposal;
  const [draft, setDraft] = useState({ stationName: values.stationName || '', date: values.dateIso?.slice(0, 10) || '', liters: values.liters?.toString() || '', pricePerLiter: values.pricePerLiter?.toString() || '', priceTotal: values.priceTotal?.toString() || '' });
  const [busy, setBusy] = useState(false);
  const hasImage = job.status !== 'awaiting_upload';
  async function action(name: string, body: unknown = {}) {
    setBusy(true);
    try {
      const res = await fetch(`/api/ocr/jobs/${job.$id}/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || 'Request failed');
      await onDone(); toast.success('Receipt updated.'); return data;
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Request failed'); return null; }
    finally { setBusy(false); }
  }
  return <Card id={`receipt-${job.$id}`} className="p-5 space-y-4">
    <header>
      <h2 className="font-semibold">{proposal.stationName || 'Receipt'}{proposal.dateIso ? ` · ${proposal.dateIso.slice(0, 10)}` : ''}</h2>
      <p className="text-sm text-neutral-600">Uploaded {new Date(job.$createdAt).toLocaleString()} · {receiptQueueLabels[job.status] || job.status}</p>
    </header>
    {editable && (proposal.conflicts?.length || 0) > 0 && <div role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <strong>OCR readers disagree.</strong> Check {proposal.conflicts!.map(c => receiptFieldLabels[c.field].toLowerCase()).join(', ')} against the original receipt before saving. Both readings are shown below.
    </div>}
    <div className="grid gap-5 md:grid-cols-2">
      <div className="space-y-3">
        {hasImage ? <><a href={`/api/receipts/${job.receiptFileId}`} target="_blank" rel="noreferrer" className="underline">Open original receipt</a>{job.receiptMimeType?.startsWith('image/') ? <Image src={`/api/receipts/${job.receiptFileId}`} alt="Original receipt" width={1200} height={1600} unoptimized className="h-[32rem] w-full rounded border bg-neutral-50 object-contain" /> : <object data={`/api/receipts/${job.receiptFileId}`} className="h-[32rem] w-full rounded border" aria-label="Original receipt"><p>Open the original receipt using the link above.</p></object>}</> : <p className="text-sm">Upload the original to start local processing.</p>}
        {editable && (job.errorMessage || proposal.warnings?.length) ? <p className="text-sm text-amber-800">{job.errorMessage || proposal.warnings?.join(' · ')}</p> : null}
        {job.status === 'awaiting_upload' && <label className="block text-sm">Finish receipt upload<Input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={async e => {
          const file = e.target.files?.[0];
          if (file) try { await uploadReceipt(job.$id, file); await onDone(); } catch (err) { toast.error(err instanceof Error ? err.message : 'Upload failed'); }
        }} /></label>}
        {editable && <><Button variant="outline" disabled={busy} onClick={() => action('retry')}>Retry local OCR</Button><label className="block text-sm">Replace receipt<Input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={busy} onChange={async e => {
          const file = e.target.files?.[0]; if (!file) return;
          const r = await action('replace');
          if (r) try { await uploadReceipt(r.replacementFileId, file); await onDone(); } catch (err) { toast.error(err instanceof Error ? err.message : 'Upload failed'); }
        }} /></label></>}
      </div>
      <form className="space-y-3" onSubmit={async e => {
        e.preventDefault(); await action('resolve', { action: 'keep', stationName: draft.stationName, dateIso: draft.date + 'T12:00:00.000Z', liters: Number(draft.liters.replace(',', '.')), pricePerLiter: Number(draft.pricePerLiter.replace(',', '.')), priceTotal: Number(draft.priceTotal.replace(',', '.')), currency: 'EUR' });
      }}>
        {(['stationName', 'date', 'liters', 'pricePerLiter', 'priceTotal'] as const).map(key => {
          const conflict = editable ? proposal.conflicts?.find(c => c.field === (key === 'date' ? 'dateIso' : key)) : undefined;
          const hintId = `${job.$id}-${key}-readings`;
          return <div key={key} className="space-y-1">
            <Label htmlFor={`${job.$id}-${key}`}>{({ stationName: 'Station', date: 'Date', liters: 'Litres', pricePerLiter: 'Price per litre (€)', priceTotal: 'Fuel subtotal (€)' })[key]}{conflict && <span className="ml-2 text-amber-800">Check this field</span>}</Label>
            <Input id={`${job.$id}-${key}`} aria-describedby={conflict ? hintId : undefined} className={conflict ? 'border-amber-500' : ''} type={key === 'date' ? 'date' : 'text'} inputMode={['liters', 'pricePerLiter', 'priceTotal'].includes(key) ? 'decimal' : undefined} required disabled={!editable || busy} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
            {conflict && <div id={hintId} className="rounded bg-amber-50 p-2 text-sm text-amber-950 space-y-1">{conflict.readings.map((reading, i) => <div key={`${reading.engine}-${i}`} className="flex flex-wrap items-center justify-between gap-2">
              <span>{reading.engine}: {formatReceiptReading(conflict.field, reading.value)}</span>
              {editable && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setDraft({ ...draft, [key]: key === 'date' ? String(reading.value).slice(0, 10) : String(reading.value) })}>Use this value</Button>}
            </div>)}</div>}
          </div>;
        })}
        {editable && <Button type="submit" disabled={busy}>Confirm and save fuel log</Button>}
        {job.status === 'duplicate' && job.duplicateOfFuelLogId && <Button type="button" variant="outline" disabled={busy} onClick={() => action('resolve', { action: 'merge' })}>Attach receipt to existing log</Button>}
      </form>
    </div>
  </Card>;
}
