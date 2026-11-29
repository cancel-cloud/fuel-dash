import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Store, User } from './store';
const derive = promisify(scrypt);
export const SESSION_COOKIE = 'fuel_session';
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export function safeUser(user: User) { return { $id: user.$id, email: user.email, name: user.name }; }
export async function hashPassword(password: string) {
  if (password.length < 12 || password.length > 128) throw Error('Password must contain 12–128 characters');
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64) as Buffer;
  return `scrypt:${salt}:${hash.toString('hex')}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [, salt, digest] = stored.split(':');
  const expected = digest ? Buffer.from(digest, 'hex') : Buffer.alloc(64);
  const actual = await derive(password.slice(0, 128), salt || 'unavailable-user', 64) as Buffer;
  return Boolean(salt && expected.length === actual.length && timingSafeEqual(expected, actual));
}
export function createSession(store: Store, userId: string) {
  const token = randomBytes(32).toString('hex');
  store.db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(tokenHash(token), userId, Date.now() + 7 * 86400000);
  store.db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  return token;
}
export function sessionUser(store: Store, token: string) {
  if (!token || token.length !== 64) return null;
  const row = store.db.prepare('SELECT u.id as "$id",u.email,u.name FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.hash=? AND s.expires>?').get(tokenHash(token), Date.now());
  return row ? row as unknown as ReturnType<typeof safeUser> : null;
}
export function allowLogin(store: Store, key: string) {
  const row = store.db.prepare('SELECT count,until_ms FROM login_attempts WHERE key=?').get(key);
  if (row && Number(row.until_ms) > Date.now() && Number(row.count) >= 8) return false;
  if (!row || Number(row.until_ms) <= Date.now()) store.db.prepare('INSERT OR REPLACE INTO login_attempts VALUES(?,1,?)').run(key, Date.now() + 600000);
  else store.db.prepare('UPDATE login_attempts SET count=count+1 WHERE key=?').run(key);
  return true;
}
