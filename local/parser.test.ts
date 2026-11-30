import { expect, it } from 'vitest';
import { parseReceipt, parseOcrResult } from './parser';
// Synthetic receipts: formats reproduced without customer data.
it('reads split OCR boxes and full Liter units without confusing net totals', () => {
 const p=parseReceipt(['ED','TANKSTELLE','40,00 Liter','Diesel','*€','67,96*A','1,699 EUR/Liter','TOTAL','67,96 EUR','NETTO 57,11 EUR','29.11.2026']);
 expect(p).toMatchObject({stationName:'ED',liters:40,pricePerLiter:1.699,priceTotal:67.96});
});
it('recognizes spaced brands, pro Liter and ISO transaction dates',()=>{
 const p=parseReceipt(['H O Y E R TANKTREFF','Diesel','40,00 Liter','67,96 EUR','1,699 EUR pro Liter','Start: 2026-11-29T12:10:00']);
 expect(p.stationName).toBe('H O Y E R TANKTREFF');expect(p.pricePerLiter).toBe(1.699);expect(p.dateIso?.slice(0,10)).toBe('2026-11-29');expect(p.priceTotal).toBe(67.96);
 expect(parseReceipt(['TOTAL','67,96 EUR']).stationName).toBe('');
});
it('uses an independently consistent fallback, and flags conflicting engines',()=>{
 const good=['ARAL','29.11.2026','40,00 Liter','1,699 EUR/Liter','Summe 67,96 EUR'];
 const p=parseOcrResult({lines:['unreadable'],alternatives:[{lines:good,engine:'tesseract'}]});
 expect(p.priceTotal).toBe(67.96);expect(p.warnings).toContain('Used local OCR fallback');
 const conflict=parseOcrResult({lines:good,alternatives:[{lines:['ARAL','28.11.2026','40,00 Liter','1,699 EUR/Liter','Summe 67,96 EUR'],engine:'tesseract'}]});
 expect(conflict.dateIso).toBeNull();expect(conflict.warnings).toContain('OCR readers disagree; check values against the original receipt');
});
it('does not silently repair contradictory fuel arithmetic',()=>{
 const p=parseReceipt(['ARAL','29.11.2026','40,00 Liter','1,799 EUR/Liter','Diesel 67,96 EUR']);
 expect(p.warnings).toContain('Fuel amounts disagree');
});
it('never labels a nearby shop item as the fuel subtotal',()=>{
 const p=parseReceipt(['ARAL','Diesel 40,00 l','1,699 EUR/l','Kaffee 3,00 EUR','Gesamt 70,96 EUR']);
 expect(p.priceTotal).toBeNull();
});
it('handles OCR currency and unit glyphs only in a fuel context',()=>{
 const p=parseReceipt(['ESSO','29.11.2026','Diesel 67,96 EUR','40,00 1 1,699 EUR/1']);
 expect(p.liters).toBe(40);expect(p.pricePerLiter).toBe(1.699);expect(p.priceTotal).toBe(67.96);
 const split=parseReceipt(['ARAL','40,00 Liter','Diesel','€','67,96','1,699','Eu','/Liter']);
 expect(split.pricePerLiter).toBe(1.699);
});
it('reports partial reader disagreements even when neither reading is complete',()=>{
 const p=parseOcrResult({lines:['ARAL','29.11.2026','39,90 Liter','1,699 EUR/Liter'],alternatives:[{engine:'tesseract',lines:['ARAL','29.11.2026','40,00 Liter','1,599 EUR/Liter']}]});
 expect(p.conflicts).toEqual([
  {field:'liters',readings:[{engine:'PaddleOCR',value:39.9},{engine:'Tesseract',value:40}]},
  {field:'pricePerLiter',readings:[{engine:'PaddleOCR',value:1.699},{engine:'Tesseract',value:1.599}]},
 ]);
 expect(p.warnings).toContain('OCR readers disagree; check values against the original receipt');
});
it('does not call a missing fallback field a disagreement',()=>{
 const p=parseOcrResult({lines:['ARAL','40,00 Liter'],alternatives:[{engine:'tesseract',lines:['ARAL']}]});
 expect(p.conflicts).toEqual([]);
});
it('reports different station brands but accepts extra header text for the same brand',()=>{
 expect(parseOcrResult({lines:['ARAL'],alternatives:[{engine:'tesseract',lines:['SHELL'] }]}).conflicts).toEqual([{field:'stationName',readings:[{engine:'PaddleOCR',value:'ARAL'},{engine:'Tesseract',value:'SHELL'}]}]);
 expect(parseOcrResult({lines:['HEM'],alternatives:[{engine:'tesseract',lines:['HEM Tankstelle']}]}).conflicts).toEqual([]);
});
