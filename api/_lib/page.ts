// Fetching a page someone saved and cleaning it into article text (Defuddle, MIT). Ported from Drift's Reading.
// Saved pages are other people's content: only http/https, never a private or home-network address, capped in time and size.
import { fail } from './http.js';

/** Swappable in tests. */
export const deps = { fetch: (input: string | URL, init?: RequestInit) => fetch(input, init) };

const PRIVATE = /^(localhost$|.*\.local$|.*\.internal$|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[?::1\]?$|\[?f[cde][0-9a-f]{2}:|\[?::ffff:)/i;

export function allowed(u: URL): boolean {
  return /^https?:$/.test(u.protocol) && !PRIVATE.test(u.hostname) && !u.username && !u.password;
}

/** Fetches a page (8 s, 4 MB, up to 5 redirects, each one checked) and returns its HTML and final address. Empty html = not a web page (a PDF, a picture…). */
export async function fetchPage(url: string): Promise<{ html: string; url: string }> {
  let u = new URL(url);
  const signal = AbortSignal.timeout(8_000);
  for (let hop = 0; hop < 6; hop++) {
    if (!allowed(u)) throw fail('That address can\'t be fetched.', 400);
    let res: Response;
    try {
      res = await deps.fetch(u, {
        redirect: 'manual', signal,
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Cairn/1.0; personal read-later)', accept: 'text/html,application/xhtml+xml' },
      });
    } catch (e: any) {
      throw fail(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'the site took too long to answer' : 'the site couldn\'t be reached', 502);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      u = new URL(res.headers.get('location')!, u);
      continue;
    }
    if (!res.ok) throw fail(`the site answered ${res.status}`, 502);
    const type = res.headers.get('content-type') ?? '';
    if (type && !/html|xml|text\/plain/i.test(type)) return { html: '', url: u.href };
    const reader = res.body?.getReader();
    if (!reader) return { html: await res.text().catch(() => ''), url: u.href };
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4_000_000) { await reader.cancel(); break; }
      chunks.push(value);
    }
    return { html: new TextDecoder().decode(Buffer.concat(chunks)), url: u.href };
  }
  throw fail('the site kept sending us somewhere else', 502);
}

export interface Cleaned { title: string; site: string; author: string; published: string; excerpt: string; cover: string; words: number; markdown: string }

/** Cleans a page into markdown + facts. */
export async function clean(html: string, url: string): Promise<Cleaned> {
  const { Defuddle } = await import('defuddle/node');
  const r: any = await Defuddle(html, url, { markdown: true });
  const markdown = String(r.content || '').slice(0, 1_500_000);
  const words = Number(r.wordCount) || (markdown.trim() ? markdown.trim().split(/\s+/).length : 0);
  return {
    title: String(r.title || '').slice(0, 300), site: String(r.site || r.domain || '').slice(0, 200), author: String(r.author || '').slice(0, 200),
    published: String(r.published || '').slice(0, 10), excerpt: String(r.description || '').slice(0, 400),
    cover: /^https:\/\//.test(r.image || '') ? String(r.image).slice(0, 2000) : '', words, markdown,
  };
}
