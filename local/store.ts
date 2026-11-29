import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export type Doc = { $id: string; ownerUserId: string; $createdAt?: string; $updatedAt?: string; [key: string]: unknown };
export type User = { $id: string; email: string; name: string; password: string };
export type Kind = 'cars' | 'logs' | 'receipts' | 'jobs';
export class Store {
  db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    const version = Number(this.db.prepare('PRAGMA user_version').get()?.user_version);
    if (version > 1) { this.db.close(); throw Error('Unsupported newer database schema'); }
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, password TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL, id TEXT NOT NULL, owner TEXT NOT NULL REFERENCES users(id), data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(kind,id));
      CREATE INDEX IF NOT EXISTS records_owner ON records(kind,owner);
      CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until_ms INTEGER NOT NULL);
      `);
    if (version === 0) this.db.exec('PRAGMA user_version=1');
  }
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  user(user: User) {
    this.db.prepare('INSERT INTO users VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email,name=excluded.name,password=excluded.password').run(user.$id, user.email.toLowerCase(), user.name, user.password);
  }
  findUser(email: string): User | null {
    const row = this.db.prepare('SELECT id as "$id",email,name,password FROM users WHERE email=? COLLATE NOCASE').get(email);
    return row ? row as unknown as User : null;
  }
  get(kind: Kind, id: string, owner: string): Doc | null {
    const row = this.db.prepare('SELECT data FROM records WHERE kind=? AND id=? AND owner=?').get(kind, id, owner);
    return row ? JSON.parse(String(row.data)) : null;
  }
  list(kind: Kind, owner: string): Doc[] {
    return this.db.prepare('SELECT data FROM records WHERE kind=? AND owner=?').all(kind, owner).map(r => JSON.parse(String(r.data)));
  }
  put(kind: Kind, input: Omit<Doc, '$id'> & { $id?: string }, preserveTimestamps = false): Doc {
    const now = new Date().toISOString();
    const doc = { ...input, $id: input.$id || randomUUID(), $createdAt: input.$createdAt || now, $updatedAt: preserveTimestamps && input.$updatedAt || now } as Doc;
    const old = this.db.prepare('SELECT owner FROM records WHERE kind=? AND id=?').get(kind, doc.$id);
    if (old && old.owner !== doc.ownerUserId) throw Error('Ownership conflict');
    this.db.prepare('INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data').run(kind, doc.$id, doc.ownerUserId, JSON.stringify(doc));
    return doc;
  }
  remove(kind: Kind, id: string, owner: string) { this.db.prepare('DELETE FROM records WHERE kind=? AND id=? AND owner=?').run(kind, id, owner); }
  all(kind: Kind): Doc[] { return this.db.prepare('SELECT data FROM records WHERE kind=?').all(kind).map(r => JSON.parse(String(r.data))); }
}
let instance: Store | undefined;
export function getStore() { return instance ??= new Store(process.env.DATABASE_PATH || './data/fuel.sqlite'); }
export const receiptDir = () => process.env.RECEIPTS_PATH || './data/receipts';
