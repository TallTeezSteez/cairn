// A site's icon, for bookmarks with no cover picture. Asked for by the list as /api/icon?host=youtube.com.
// Tries, in this order: the site's own home-screen icon (big and sharp), Google's icon lookup at 128 px (knows the
// big sites whose own files are tiny or hidden behind a sign-in, like YouTube and Gmail), then the site's small tab icon.
// The lookups happen here on the server, so the icon service sees Cairn's server, not your browser.
// Only real pictures are passed on (checked by their first bytes, never SVG, which can carry script).
import { answer, fail } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { allowed, deps } from './_lib/page.js';

const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i;
const MAX = 512_000;

/** What kind of picture these bytes are, or '' if they aren't one we pass on. */
export function pictureType(b: Uint8Array): string {
  const at = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  if (at(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (at(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0x00, 0x00, 0x01, 0x00)) return 'image/x-icon';
  if (at(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}

/** Fetches one candidate (4 s, 512 kB, up to 4 redirects, each checked). Null unless it is a real picture. */
async function grab(url: string): Promise<{ body: Uint8Array; type: string } | null> {
  try {
    let u = new URL(url);
    const signal = AbortSignal.timeout(4000);
    for (let hop = 0; hop < 5; hop++) {
      if (!allowed(u)) return null;
      const res = await deps.fetch(u, { redirect: 'manual', signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; Cairn/1.0; personal bookmarks)', accept: 'image/*' } });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { u = new URL(res.headers.get('location')!, u); continue; }
      if (!res.ok) return null;
      if (Number(res.headers.get('content-length') ?? 0) > MAX) return null;
      const body = new Uint8Array(await res.arrayBuffer());
      if (body.length < 60 || body.length > MAX) return null;
      const type = pictureType(body);
      return type ? { body, type } : null;
    }
  } catch { /* unreachable, too slow, not a picture: same answer */ }
  return null;
}

export const GET = (req: Request) => answer(async () => {
  await requireUser(req);
  const host = (new URL(req.url).searchParams.get('host') ?? '').trim().toLowerCase();
  if (!HOST.test(host)) throw fail('Not a site name.', 400);
  const [own, lookup] = await Promise.all([
    grab(`https://${host}/apple-touch-icon.png`),
    grab(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`),
  ]);
  const icon = own ?? lookup ?? await grab(`https://${host}/favicon.ico`);
  const safe = { 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'referrer-policy': 'no-referrer' };
  if (!icon) return new Response(null, { status: 404, headers: { ...safe, 'cache-control': 'private, max-age=86400' } });
  return new Response(icon.body as BodyInit, { status: 200, headers: { ...safe, 'content-type': icon.type, 'cache-control': 'private, max-age=2592000' } });
});
