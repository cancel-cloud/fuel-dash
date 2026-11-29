export type Proposal = { stationName: string; dateIso: string | null; liters: number | null; pricePerLiter: number | null; priceTotal: number | null; currency: string; warnings: string[] };
export function parseReceipt(lines: string[]): Proposal {
  const text = lines.join('\n');
  const number = (v?: string) => v ? Number(v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v) : null;
  const liters = number(text.match(/(\d{1,3}[,.]\d{1,3})\s*(?:l\b|liter)/i)?.[1]);
  const pricePerLiter = number(text.match(/(\d[,.]\d{3})\s*(?:€|EUR)?\s*\/\s*l\b/i)?.[1]) ?? number(text.match(/(?:€|EUR)\s*\/\s*l\s*(\d[,.]\d{3})/i)?.[1]);
  const fuelLines = lines.filter(l => /diesel|super|benzin|ultimate|v-power|e10|e5|kraftstoff/i.test(l));
  let priceTotal = number(fuelLines.map(l => l.match(/(?:EUR|€)\s*(\d{1,4}[,.]\d{2})(?!\d)/i)?.[1] || l.match(/(\d{1,4}[,.]\d{2})(?!\d)\s*(?:EUR|€)/i)?.[1]).find(Boolean));
  // Overall totals are only a fuel candidate when independently corroborated.
  if (!priceTotal) {
    const total = number(text.match(/(?:summe|gesamt|total|betrag)\s*[:€\s]*(?:EUR\s*)?(\d{1,4}[,.]\d{2})(?!\d)/i)?.[1]);
    if (total && liters && pricePerLiter && Math.abs(Math.round(liters * 1000) * Math.round(pricePerLiter * 1000) / 10000 - Math.round(total * 100)) <= 3) priceTotal = total;
  }
  const date = text.match(/\b(\d{2})[./](\d{2})[./](\d{2}|\d{4})\b/);
  let dateIso: string | null = null;
  if (date) {
    const year = Number(date[3]) + (date[3].length === 2 ? 2000 : 0);
    const value = new Date(Date.UTC(year, Number(date[2]) - 1, Number(date[1]), 12));
    if (value.getUTCFullYear() === year && value.getUTCMonth() === Number(date[2]) - 1 && value.getUTCDate() === Number(date[1])) dateIso = value.toISOString();
  }
  const warnings: string[] = [];
  if (!liters || !pricePerLiter || !priceTotal || !dateIso) warnings.push('Missing fields require manual entry');
  if (liters && pricePerLiter && priceTotal && Math.abs(Math.round(liters * 1000) * Math.round(pricePerLiter * 1000) / 10000 - Math.round(priceTotal * 100)) > 3) warnings.push('Fuel amounts disagree');
  const stationName = lines.find(l => /aral|shell|esso|total|jet\b|avia|star\b|hem\b|omv|agip|eni\b|bft/i.test(l)) || '';
  return { stationName, dateIso, liters, pricePerLiter, priceTotal, currency: 'EUR', warnings };
}
