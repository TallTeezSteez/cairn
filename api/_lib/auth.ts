// Sign-in. One user, one password (stored only as a scrypt hash). The session is a signed cookie.
// CAIRN_SECRET (set in Vercel, kept in 1Password) signs the cookie, and typing it once on the first-start
// screen is what lets you set the password.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getSetting, ready } from './db.js';
import { fail, sameOrigin, sha } from './http.js';

export const COOKIE = 'cairn_s';
export const SESSION_DAYS = 90;

const secret = (): string => {
  const s = process.env.CAIRN_SECRET;
  if (!s || s.length < 16) throw fail('Cairn isn\'t set up yet (CAIRN_SECRET is missing in Vercel, or shorter than 16 characters).', 500);
  return s;
};
export const hasSecret = (): boolean => (process.env.CAIRN_SECRET ?? '').length >= 16;

const same = (a: string, b: string): boolean => {
  const x = Buffer.from(sha(a)), y = Buffer.from(sha(b));
  return timingSafeEqual(x, y);
};
export const secretMatches = (typed: string): boolean => same(String(typed ?? ''), secret());

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 });
  return `s1$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export function checkPassword(pw: string, stored: string): boolean {
  const [v, salt, key] = String(stored ?? '').split('$');
  if (v !== 's1' || !salt || !key) return false;
  const want = Buffer.from(key, 'base64url');
  const got = scryptSync(String(pw ?? ''), Buffer.from(salt, 'base64url'), want.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(want, got);
}

const sign = (payload: string): string => createHmac('sha256', secret()).update(payload).digest('base64url');

/** A session value: version, when it ends, which password it was made under, and the signature. */
export function makeSession(pwv: number, days = SESSION_DAYS): string {
  const payload = `v1.${Math.floor(Date.now() / 1000) + days * 86400}.${pwv}`;
  return `${payload}.${sign(payload)}`;
}

export function readSession(req: Request): { pwv: number } | null {
  const raw = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  const payload = parts.slice(0, 3).join('.');
  let ok = false;
  try { ok = same(parts[3], sign(payload)); } catch { return null; }
  if (!ok || Number(parts[1]) * 1000 < Date.now()) return null;
  return { pwv: Number(parts[2]) };
}

export function sessionCookie(value: string, maxAgeSeconds: number): string {
  const secure = process.env.CAIRN_INSECURE_COOKIE === '1' ? '' : ' Secure;';
  return `${COOKIE}=${value}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export interface Account { hash: string; pwv: number }
export const getAccount = () => getSetting<Account>('account');

/** Every API call except sign-in goes through this. Throws 401 "Please sign in." */
export async function requireUser(req: Request): Promise<void> {
  await ready();
  if (req.method !== 'GET' && !sameOrigin(req)) throw fail('That request came from somewhere else.', 403);
  const s = readSession(req);
  const acct = s ? await getAccount() : undefined;
  if (!s || !acct || acct.pwv !== s.pwv) throw fail('Please sign in.', 401);
}
