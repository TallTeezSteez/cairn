// Small helpers every API file uses: answers, reading the request, and the try-limits.
import { createHash } from 'node:crypto';
import { db } from './db.js';

const HEADERS = {
  'content-type': 'application/json',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
};

export const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });
export const bad = (error: string, status = 400) => json({ error }, status);

/** An error with a status the user is meant to see as-is. */
export const fail = (message: string, status = 400) => Object.assign(new Error(message), { status });

/** Runs a handler and turns a thrown error into a plain-words answer. */
export async function answer(run: () => Promise<Response>): Promise<Response> {
  try { return await run(); } catch (e: any) {
    const status = Number(e?.status) || 500;
    if (status >= 500) console.error(e);
    return bad(status >= 500 && !e?.status ? 'Something went wrong on our side. Try again.' : e?.message ?? 'Something went wrong.', status);
  }
}

/** Reads a JSON body, refusing anything over `max` characters (256 kB unless told otherwise). */
export async function body(req: Request, max = 256_000): Promise<any> {
  const t = await req.text();
  if (t.length > max) throw fail('That is too big to send.', 413);
  try { const v = JSON.parse(t || '{}'); return v && typeof v === 'object' ? v : {}; } catch { throw fail('Bad request.', 400); }
}

export const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

/** A stand-in for the sender (a hash of their address, never the address itself). */
export function who(req: Request, scope: string): string {
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  return sha(`${scope}:${ip}`).slice(0, 24);
}

/** True if `key` has hit `limit` in the last `minutes`. */
export async function tooMany(key: string, limit: number, minutes: number): Promise<boolean> {
  const rows = await db()`select count(*)::int as n from hits where k = ${key} and at > now() - make_interval(mins => ${minutes}::int)`;
  return Number(rows[0]?.n ?? 0) >= limit;
}

/** Counts one hit for `key` (and clears out hits older than a day now and then). */
export async function hit(key: string): Promise<void> {
  const sql = db();
  await sql`insert into hits (k) values (${key})`;
  if (Math.random() < 0.05) await sql`delete from hits where at < now() - interval '1 day'`;
}

/** Changes must come from Cairn's own pages: a browser on another site sends a different Origin. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true; // not a browser page (the extension and the Shortcut use a device key instead)
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? new URL(req.url).host;
  try { return new URL(origin).host === host; } catch { return false; }
}

export const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
