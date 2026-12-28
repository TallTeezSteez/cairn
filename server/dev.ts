// Local API server for `npm run dev`: the same handlers Vercel runs, on port 8787, with a local database in .data/.
// Vite sends /api/* here (vite.config.ts). The setup key in dev is "dev-secret-dev-secret".
import { createServer } from 'node:http';
import { useDb } from '../api/_lib/db.js';
import { localDb } from './pglite.js';

process.env.CAIRN_SECRET ??= 'dev-secret-dev-secret';
process.env.CAIRN_INSECURE_COOKIE = '1';
const port = Number(process.env.PORT) || 8787;
const { sql } = await localDb(process.env.CAIRN_MEMORY === '1' ? undefined : '.data/pg');
useDb(sql);

// A 128 px and a 16 px square, as stand-in site icons.
const BIG_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAIAAABMXPacAAAA+klEQVR4nO3RMQ0AMAzAsPIHMjIDtHcwesRSAETy3PO02KwfxAMAoB0AAO0AAGgHAEA7AADaAQDQDgCAdgAAtAMAoB0AAO0AAGgHAEA7AADaAQDQDgCAdgAAtAMAoB0AAO0AAGgHAEA7AADaAQDQDgCAdgAAtAMAoB0AAO0AAGgHAEA7AADaAQDQDgCAdgAAtAMAoB0AAO0AAGgHAEA7AADaAQDQDgCAdgAAtAMAoB0AAO0AAGgHAEA7AADaAQDQDgCAdgAAtAMAoB0AAO0AAGgHAEA7AADaAQDQDgCAdgAAtAMAoB0AAO0AAGgHAEA7AADaAQDQDgCAdh90RgkHOue3vgAAAABJRU5ErkJggg==';
const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGPo3PKLJMQwqmFUw/DVAAD83Tcfyk/IqwAAAABJRU5ErkJggg==';

// CAIRN_DEMO=1: saved links get a made-up article instead of a real fetch (for the click-through check, which has no internet).
if (process.env.CAIRN_DEMO === '1') {
  const { deps } = await import('../api/_lib/page.js');
  deps.fetch = async (input) => {
    const u = new URL(String(input));
    // Stand-in icons: one site has its own big icon, one is only known to the icon lookup, one has just a tiny tab icon.
    const png = (px: number) => new Response(Buffer.from(px === 16 ? TINY_PNG : BIG_PNG, 'base64'), { headers: { 'content-type': 'image/png' } });
    if (u.pathname === '/apple-touch-icon.png') return u.hostname === 'hvacschool.com' ? png(128) : new Response('no', { status: 404 });
    if (u.hostname === 'www.google.com' && u.pathname === '/s2/favicons') return u.searchParams.get('domain') === 'gohunt.com' ? png(128) : new Response('no', { status: 404 });
    if (u.pathname === '/favicon.ico') return u.hostname === 'site3.example.com' ? png(16) : new Response('<html>not an icon</html>', { headers: { 'content-type': 'text/html' } });
    if (u.pathname.endsWith('.pdf')) return new Response('%PDF', { headers: { 'content-type': 'application/pdf' } });
    const title = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? u.hostname).replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());
    const html = `<!doctype html><html><head><title>${title}</title><meta name="description" content="A demo article about ${title.toLowerCase()} from ${u.hostname}.">
      <meta name="author" content="Demo Writer"></head><body><article><h1>${title}</h1>
      <p>${`This is a made-up article about ${title.toLowerCase()} so the reading list has something to show. `.repeat(14)}</p>
      <p>${'The reversing valve shifts and the outdoor coil warms until the frost is gone. '.repeat(14)}</p></article></body></html>`;
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
}

const ROUTES = ['auth', 'sync', 'items', 'collections', 'import', 'icon'];

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    const name = url.pathname.replace(/^\/api\//, '').replace(/\/$/, '');
    if (!ROUTES.includes(name)) { res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"Not found."}'); return; }
    const mod = await import(`../api/${name}.ts`);
    const handler = mod[req.method ?? 'GET'];
    if (!handler) { res.writeHead(405, { 'content-type': 'application/json' }).end('{"error":"Not allowed."}'); return; }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method ?? 'GET') ? undefined : Buffer.concat(chunks) });
    const out: Response = await handler(request);
    const h: Record<string, string | string[]> = {};
    out.headers.forEach((v, k) => { h[k] = v; });
    const cookies = out.headers.getSetCookie?.() ?? [];
    if (cookies.length) h['set-cookie'] = cookies;
    res.writeHead(out.status, h).end(Buffer.from(await out.arrayBuffer()));
  } catch (e) {
    console.error(e);
    res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"The dev server tripped."}');
  }
}).listen(port, '127.0.0.1', () => console.log(`Cairn API on http://127.0.0.1:${port}`));
