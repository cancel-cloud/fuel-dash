import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from './store';
import { hashPassword, verifyPassword, createSession, sessionUser } from './auth';
import { parseReceipt } from './parser';

describe('local persistence and auth', () => {
  it('persists owned records, hides other owners and rolls back failed writes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fuel-'));
    const path = join(dir, 'db.sqlite');
    let store = new Store(path);
    store.user({ $id: 'a', name: 'A', email: 'a@test.local', password: '' });
    store.user({ $id: 'b', name: 'B', email: 'b@test.local', password: '' });
    store.put('cars', { $id: 'car', ownerUserId: 'a', brand: 'VW' });
    expect(store.get('cars', 'car', 'b')).toBeNull();
    expect(() => store.transaction(() => { store.put('cars', { $id: 'other', ownerUserId: 'a' }); throw Error('rollback'); })).toThrow();
    expect(store.get('cars', 'other', 'a')).toBeNull();
    store.db.close(); store = new Store(path);
    expect(store.get('cars', 'car', 'a')?.brand).toBe('VW');
    store.db.close(); rmSync(dir, { recursive: true });
  });
  it('hashes passwords and stores opaque expiring sessions as hashes', async () => {
    const password = await hashPassword('correct horse battery');
    expect(await verifyPassword('wrong', password)).toBe(false);
    expect(await verifyPassword('correct horse battery', password)).toBe(true);
    const store = new Store(':memory:');
    store.user({ $id: 'a', email: 'a@test.local', name: 'A', password });
    const token = createSession(store, 'a');
    expect(sessionUser(store, token)?.$id).toBe('a');
    expect(JSON.stringify(store.db.prepare('SELECT * FROM sessions').all())).not.toContain(token);
    store.db.exec('UPDATE sessions SET expires = 0');
    expect(sessionUser(store, token)).toBeNull();
  });
});

describe('German fuel receipt extraction', () => {
  it('normalizes German decimals and validates fuel subtotal', () => {
    const p = parseReceipt(['ARAL', '29.11.2026', 'Diesel 40,00 l', '1,699 EUR/l', 'Diesel EUR 67,96']);
    expect(p.liters).toBe(40); expect(p.pricePerLiter).toBe(1.699); expect(p.priceTotal).toBe(67.96);
    expect(p.dateIso).toBe('2026-11-29T12:00:00.000Z');
    expect(p.warnings).not.toContain('Fuel amounts disagree');
  });
  it('does not substitute a mixed shopping total for a fuel subtotal', () => {
    const p = parseReceipt(['SHELL', 'Diesel 40,00 l', '1,699 EUR/l', 'Kaffee 3,00', 'Gesamt 70,96']);
    expect(p.priceTotal).toBeNull(); expect(p.warnings.length).toBeGreaterThan(0);
  });
  it('keeps missing date and amounts unknown', () => {
    const p = parseReceipt(['unreadable']); expect(p.dateIso).toBeNull(); expect(p.liters).toBeNull(); expect(p.priceTotal).toBeNull();
  });
});
it('preserves decimal dots in unit prices and refuses uncorroborated totals',()=>{
 const dot=parseReceipt(['ARAL','29.11.2026','Diesel 40.00 l','1.699 EUR/l','Gesamt 67.96']);
 expect(dot.pricePerLiter).toBe(1.699);expect(dot.priceTotal).toBe(67.96);
 const mixed=parseReceipt(['ARAL','Diesel 40,00 l','1,699 EUR/l','Motoröl 12,00','Gesamt 79,96']);
 expect(mixed.priceTotal).toBeNull();
});
it('refuses an unknown newer database schema without changing its version',()=>{
 const dir=mkdtempSync(join(tmpdir(),'schema-'));const path=join(dir,'db');const s=new Store(path);s.db.exec('PRAGMA user_version=9');s.db.close();
 expect(()=>new Store(path)).toThrow(/schema/i);rmSync(dir,{recursive:true});
});
