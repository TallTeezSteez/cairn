// Web address clean-up. `urlKey` is what makes two spellings of the same page count as one bookmark.

const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|ref_src|igshid|yclid|_hsenc|_hsmi|vero_id|oly_anon_id|oly_enc_id)$/i;

/** Turns what the user typed or pasted into a full address. Throws a plain message when it isn't one. */
export function normalizeUrl(input: string): string {
  let s = String(input ?? '').trim();
  const fail = () => new Error("That doesn't look like a web address.");
  if (!s || /\s/.test(s)) throw fail();
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:\/\//i.test(s)) throw fail(); // javascript:, file:, mailto:…
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try { u = new URL(s); } catch { throw fail(); }
  if (!u.hostname.includes('.') && u.hostname !== 'localhost') throw fail();
  if (u.username || u.password) throw fail();
  return u.href.replace(/^(https?:\/\/[^/]+)\/$/, '$1');
}

/** The same page always gives the same key: host without www, no tracking tags, no #part, no trailing slash, no http/https. */
export function urlKey(url: string): string {
  let u: URL;
  try { u = new URL(normalizeUrl(url)); } catch { return ''; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '') + (u.port ? `:${u.port}` : '');
  const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a, x], [b, y]) => (a === b ? x.localeCompare(y) : a.localeCompare(b)));
  const q = params.map(([k, v]) => (v === '' ? encodeURIComponent(k) : `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)).join('&');
  const path = u.pathname.replace(/\/+$/, '');
  return `${host}${path}${q ? `?${q}` : ''}`;
}

/** "hvacschool.com" from an address. */
export function siteOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/** True when the text in the box is a link to save rather than words to search for. */
export function looksLikeUrl(text: string): boolean {
  const s = text.trim();
  if (!s || /\s/.test(s)) return false;
  if (/^https?:\/\//i.test(s)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/\S*)?$/i.test(s) && /\.[a-z]{2,}(:\d+)?(\/|$)/i.test(s);
}

/** A short name for a page that gave no title: "youtube.com", or "example.com/guides/setup". */
export function shortName(url: string): string {
  try {
    const u = new URL(url);
    const path = decodeURIComponent(u.pathname).replace(/\/+$/, '');
    return `${u.hostname.replace(/^www\./, '')}${path}`.slice(0, 120);
  } catch { return url; }
}

/** Which hand-picked order a list uses. */
export const ORDER_KEY = /^(inbox|later|favorites|archive|all|c:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|tag:.{1,60})$/i;
