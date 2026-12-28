import { beforeAll, describe, expect, it } from 'vitest';
import * as icon from '../api/icon.js';
import { deps } from '../api/_lib/page.js';
import { freshDb, signedIn } from './helpers.js';

const bytes = (...magic: number[]) => new Uint8Array([...magic, ...Array(120).fill(7)]);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47), ICO = bytes(0, 0, 1, 0), JPG = bytes(0xff, 0xd8, 0xff);
const pic = (b: Uint8Array, type = 'application/octet-stream') => new Response(b as BodyInit, { headers: { 'content-type': type } });

describe('site icons', () => {
  let cookie = '';
  const asked: string[] = [];
  const get = async (host: string, withCookie = true) => {
    const res = await icon.GET(new Request(`https://cairn.test/api/icon?host=${encodeURIComponent(host)}`, { headers: { host: 'cairn.test', ...(withCookie ? { cookie } : {}) } }));
    return { status: res.status, type: res.headers.get('content-type'), cache: res.headers.get('cache-control'), csp: res.headers.get('content-security-policy'), first: new Uint8Array(await res.arrayBuffer())[0] };
  };

  beforeAll(async () => {
    await freshDb();
    cookie = await signedIn();
    const pages: Record<string, () => Response> = {
      'https://draftline.example/apple-touch-icon.png': () => pic(PNG, 'image/png'),
      'https://www.google.com/s2/favicons?domain=draftline.example&sz=128': () => pic(JPG),
      'https://www.google.com/s2/favicons?domain=youtube.example&sz=128': () => pic(JPG, 'image/jpeg'),
      'https://youtube.example/favicon.ico': () => pic(ICO),
      'https://mail.example/apple-touch-icon.png': () => new Response(null, { status: 302, headers: { location: 'https://accounts.example/signin' } }),
      'https://accounts.example/signin': () => new Response('<html>Sign in</html>', { headers: { 'content-type': 'text/html' } }),
      'https://www.google.com/s2/favicons?domain=mail.example&sz=128': () => pic(PNG),
      'https://tiny.example/favicon.ico': () => pic(ICO, 'image/x-icon'),
      'https://svg.example/apple-touch-icon.png': () => new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' + ' '.repeat(80), { headers: { 'content-type': 'image/png' } }),
      'https://svg.example/favicon.ico': () => new Response('<html>' + 'x'.repeat(100) + '</html>', { headers: { 'content-type': 'image/x-icon' } }),
      'https://huge.example/apple-touch-icon.png': () => pic(new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...Array(600_000).fill(1)])),
      'https://inside.example/apple-touch-icon.png': () => new Response(null, { status: 301, headers: { location: 'http://192.168.1.1/icon.png' } }),
    };
    deps.fetch = async (input) => {
      const url = String(input);
      asked.push(url);
      if (url.startsWith('http://192.168.')) throw new Error('a private address must never be fetched');
      return pages[url]?.() ?? new Response('nope', { status: 404 });
    };
  });

  it("prefers the site's own big icon", async () => {
    expect(await get('draftline.example')).toMatchObject({ status: 200, type: 'image/png', first: 0x89 });
  });
  it('falls back to the icon lookup when the site has no big icon of its own', async () => {
    expect(await get('youtube.example')).toMatchObject({ status: 200, type: 'image/jpeg', first: 0xff });
  });
  it('is not fooled by a sign-in page where the icon should be', async () => {
    expect(await get('mail.example')).toMatchObject({ status: 200, type: 'image/png' });
  });
  it("uses the small tab icon when that's all there is", async () => {
    expect(await get('tiny.example')).toMatchObject({ status: 200, type: 'image/x-icon', first: 0 });
  });
  it('passes on only real pictures: no SVG or web page dressed up as one, nothing oversized', async () => {
    expect((await get('svg.example')).status).toBe(404);
    expect((await get('huge.example')).status).toBe(404);
    expect((await get('nothing.example')).status).toBe(404);
  });
  it('never follows a redirect to a private address', async () => {
    expect((await get('inside.example')).status).toBe(404);
    expect(asked.some((u) => u.startsWith('http://192.168.'))).toBe(false);
  });
  it('lets the browser keep icons for a month and locks the response down', async () => {
    const r = await get('draftline.example');
    expect(r.cache).toBe('private, max-age=2592000');
    expect(r.csp).toContain('sandbox');
  });
  it('refuses things that are not site names, and anyone not signed in', async () => {
    for (const bad of ['', 'localhost', '192.168.1.1', 'a b.com', 'evil.com/x', 'x'.repeat(300) + '.com']) expect((await get(bad)).status, bad).toBe(400);
    expect((await get('draftline.example', false)).status).toBe(401);
  });
});
