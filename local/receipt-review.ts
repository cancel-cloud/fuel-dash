export const receiptFieldLabels = {
  stationName: 'Station',
  liters: 'Litres',
  pricePerLiter: 'Price per litre',
  priceTotal: 'Fuel subtotal',
  dateIso: 'Date',
} as const;
export type ReceiptField = keyof typeof receiptFieldLabels;
export type ReceiptConflict = { field: ReceiptField; readings: { engine: string; value: string | number }[] };
export const receiptQueueLabels: Record<string, string> = {
  attention: 'Needs attention', review: 'Awaiting confirmation', awaiting_upload: 'Upload incomplete',
  pending: 'Queued', processing: 'Processing', failed: 'OCR failed', duplicate: 'Possible duplicate',
  finished: 'Completed', completed: 'Completed', resolved_merged: 'Attached to existing log',
  resolved_kept: 'Saved separately', replaced: 'Replaced',
};
export function needsReceiptAttention(status: string) {
  return ['review', 'failed', 'duplicate', 'awaiting_upload'].includes(status);
}
export function matchesReceiptQueue(status: string, queue: string | null) {
  if (!queue) return true;
  if (queue === 'attention') return needsReceiptAttention(status);
  if (queue === 'finished') return ['completed', 'resolved_kept', 'resolved_merged'].includes(status);
  return status === queue;
}
export function formatReceiptReading(field: ReceiptField, value: string | number) {
  if (field === 'stationName') return String(value);
  if (field === 'dateIso') return String(value).slice(0, 10);
  if (field === 'liters') return `${Number(value).toFixed(3)} L`;
  if (field === 'pricePerLiter') return `€${Number(value).toFixed(3)}/L`;
  return `€${Number(value).toFixed(2)}`;
}
