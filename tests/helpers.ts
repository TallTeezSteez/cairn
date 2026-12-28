// Test rig: a fresh in-memory Postgres per test file, and a way to call the API handlers like a browser would.
import { useDb, type Sql } from '../api/_lib/db.js';
import { deps } from '../api/_lib/page.js';
import { localDb } from '../server/pglite.js';
import * as auth from '../api/auth.js';

process.env.CAIRN_SECRET = 'test-secret-test-secret';
process.env.CAIRN_INSECURE_COOKIE = '1';

export const SECRET = process.env.CAIRN_SECRET;
export const PASSWORD = 'correct horse';

export async function freshDb(): Promise<{ sql: Sql; close: () => Promise<void> }> {
  const d = await localDb();
  useDb(d.sql);
  return d;
}

type Handler = (req: Request) => Promise<Response>;

export async function call(handler: Handler, method: string, path: string, opts: { body?: unknown; cookie?: string; ip?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { host: 'cairn.test', 'x-real-ip': opts.ip ?? '1.2.3.4' };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.origin) headers.origin = opts.origin;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await handler(new Request(`https://cairn.test${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }));
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  return { status: res.status, data: (await res.json()) as any, cookie };
}

/** Sets the password and returns the session cookie. */
export async function signedIn(): Promise<string> {
  const r = await call(auth.POST, 'POST', '/api/auth', { body: { action: 'setup', secret: SECRET, password: PASSWORD } });
  if (r.status !== 200) throw new Error(`setup failed: ${JSON.stringify(r.data)}`);
  return r.cookie;
}

const ARTICLE = `<!doctype html><html><head><title>How heat pumps defrost</title><meta name="author" content="Bryan Orr">
<meta property="og:image" content="https://example.com/cover.jpg"><meta name="description" content="A plain walk through the defrost cycle."></head>
<body><nav>Home | About</nav><article><h1>How heat pumps defrost</h1>
<p>${'When the outdoor coil drops below freezing, frost builds on the fins and airflow falls off. '.repeat(12)}</p>
<p>${'The board watches coil temperature and run time, then reverses the valve to melt the frost. '.repeat(12)}</p>
<p>The word quokka appears only in the article text.</p></article><footer>Copyright</footer></body></html>`;

/** Replaces the page fetcher with canned answers by address. */
export function stubWeb(pages: Record<string, () => Response | Promise<Response>> = {}) {
  deps.fetch = async (input) => {
    const url = String(input);
    for (const [prefix, make] of Object.entries(pages)) if (url.startsWith(prefix)) return make();
    return new Response(ARTICLE, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
}
