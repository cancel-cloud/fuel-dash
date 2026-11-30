import type { ReceiptConflict, ReceiptField } from './receipt-review';
export type Proposal = { stationName: string; dateIso: string | null; liters: number | null; pricePerLiter: number | null; priceTotal: number | null; currency: string; warnings: string[]; conflicts?: ReceiptConflict[] };
export type OcrResult = { lines: string[]; alternatives?: { lines: string[]; engine?: string }[]; fallbackError?: boolean };
const number = (v?: string) => v ? Number(v.replace(',', '.')) : null;
const fuel = /diesel|super|benzin|ultimate|v-power|e10|e5|kraftstoff/i;
const money = /(?<![\d,.])(\d{1,4}[,.]\d{2})(?!\d)/g;
function agrees(liters: number, unit: number, total: number) {
  return Math.abs(Math.round(liters * 1000) * Math.round(unit * 1000) / 10000 - Math.round(total * 100)) <= 3;
}
export function parseReceipt(lines: string[]): Proposal {
  const text = lines.join('\n');
  let liters = number(text.match(/(?<![\d,.])(\d{1,3}[,.]\d{1,3})\s*(?:liter\b|l\b)/i)?.[1]);
  const pricePerLiter = number(text.match(/(?<![\d,.])(\d[,.]\d{3})\s*(?:€|EUR|Eu)?\s*(?:\/|pro)\s*(?:liter|l|1)\b/i)?.[1])
    ?? number(text.match(/(?:€|EUR)\s*\/\s*(?:liter|l)\s*(\d[,.]\d{3})\b/i)?.[1]);
  if (!liters && pricePerLiter && fuel.test(text)) liters = number(text.match(/(?<![\d,.])(\d{1,3}[,.]\d{1,3})\s+1\s+(?=\d[,.]\d{3}\s*(?:EUR|€)\/1)/i)?.[1]);
  // Read explicit currency amounts near the fuel item, including separate OCR boxes.
  // Never infer an amount from multiplication: a printed candidate must exist.
  const fuelAmounts = lines.flatMap((line, i) => {
    if (!fuel.test(line)) return [];
    const parts = [line.replace(/\d{1,3}[,.]\d{1,3}\s*(?:liter|l)\b/ig, '')];
    for (const next of lines.slice(i + 1, i + 4)) {
      if (!/^[\d\s.,*#€_]*(?:(?:EUR|UR|A)[\d\s.,*#€_]*)*$/i.test(next)) break;
      parts.push(next);
    }
    const block = parts.join('\n');
    if (!/EUR|€/.test(block)) return [];
    return [...block.matchAll(/(?:EUR|€)\s*(\d{1,4}[,.]\d{2})(?!\d)|(\d{1,4}[,.]\d{2})(?!\d)\s*(?:EUR|€)/g)].map(m => Number((m[1] || m[2]).replace(',', '.')));
  });
  let priceTotal = fuelAmounts[0] ?? null;
  if (liters && pricePerLiter) {
    const explicitAmounts = [...text.matchAll(money)].map(m => Number(m[1].replace(',', '.')));
    const corroborated = [...new Set(explicitAmounts.filter(v => agrees(liters, pricePerLiter, v)))];
    if (corroborated.length === 1) priceTotal = corroborated[0];
  }
  const dates = [...text.matchAll(/\b(\d{2})[./](\d{2})[./](\d{4}|\d{2})\b/g)].map(m => [Number(m[3]) + (m[3].length === 2 ? 2000 : 0), Number(m[2]), Number(m[1])]);
  if (!dates.length) for (const m of text.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})(?=T|\b)/g)) dates.push([Number(m[1]), Number(m[2]), Number(m[3])]);
  const validDates = dates.filter(([y, m, d]) => {
    const value = new Date(Date.UTC(y, m - 1, d, 12));
    return y >= 2000 && value.getUTCFullYear() === y && value.getUTCMonth() === m - 1 && value.getUTCDate() === d;
  });
  const uniqueDates = [...new Set(validDates.map(([y, m, d]) => new Date(Date.UTC(y, m - 1, d, 12)).toISOString()))];
  const dateIso = uniqueDates.length === 1 ? uniqueDates[0] : null;
  const stationName = lines.slice(0, 12).find(l => {
    const compact = l.replace(/\s/g, '');
    return /aral|shell|esso|totalenergies|totalstation|jet(?:-|tank)|avia|hoyer|hem|omv|agip|bft|^ed$|^edtankstelle|^eni$/i.test(compact)
      || /^(ARAL|SHELL|ESSO|JET|STAR|HEM|TOTAL)$/i.test(l.trim()) && !/^(TOTAL)$/i.test(l.trim());
  }) || '';
  const warnings: string[] = [];
  if (!liters || !pricePerLiter || !priceTotal || !dateIso || !stationName) warnings.push('Missing fields require manual entry');
  if (uniqueDates.length > 1) warnings.push('Receipt dates disagree');
  if (liters && pricePerLiter && priceTotal && !agrees(liters, pricePerLiter, priceTotal)) warnings.push('Fuel amounts disagree');
  return { stationName, dateIso, liters, pricePerLiter, priceTotal, currency: 'EUR', warnings };
}
export function parseOcrResult(result: OcrResult): Proposal {
  const primary = parseReceipt(result.lines);
  const alternatives = (result.alternatives || []).map(r => parseReceipt(r.lines));
  const usable = (p: Proposal) => Boolean(p.liters && p.pricePerLiter && p.priceTotal && p.dateIso && !p.warnings.includes('Fuel amounts disagree'));
  const fallback = alternatives.find(usable);
  const selected = !usable(primary) && fallback ? fallback : primary;
  const readers = [{ engine: 'PaddleOCR', proposal: primary }, ...(result.alternatives || []).map((r, i) => ({ engine: r.engine === 'tesseract' ? 'Tesseract' : r.engine || `Reader ${i + 2}`, proposal: alternatives[i] }))];
  const conflicts: ReceiptConflict[] = (['liters', 'pricePerLiter', 'priceTotal', 'dateIso', 'stationName'] as ReceiptField[]).flatMap(field => {
    const readings = readers.flatMap(r => r.proposal[field] === null || r.proposal[field] === '' ? [] : [{ engine: r.engine, value: r.proposal[field]! }]);
    const identities = readings.map(r => {
      if (field !== 'stationName') return r.value;
      const compact = String(r.value).toLowerCase().replace(/\s/g, '');
      const brand = compact.match(/total|shell|aral|esso|jet|avia|hoyer|hem|omv|agip|bft|^ed|^eni|^star/)?.[0];
      return brand || compact;
    });
    return new Set(identities).size > 1 ? [{ field, readings }] : [];
  });
  const proposal = { ...selected, conflicts, stationName: selected.stationName || primary.stationName, warnings: [...selected.warnings] };
  if (selected !== primary) proposal.warnings.push('Used local OCR fallback');
  // A complete independent reader can challenge another complete reading.
  // Incomplete/noisy fallback output cannot overwrite primary values.
  for (const other of [primary, ...alternatives].filter(p => p !== selected && usable(p) && usable(selected))) {
    for (const key of ['liters', 'pricePerLiter', 'priceTotal', 'dateIso'] as const) {
      if (other[key] !== selected[key]) { Object.assign(proposal, { [key]: null }); }
    }
  }
  if (conflicts.length) proposal.warnings.push('OCR readers disagree; check values against the original receipt');
  if (result.fallbackError) proposal.warnings.push('Local OCR fallback unavailable; verify receipt');
  return proposal;
}
