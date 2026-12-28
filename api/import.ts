// Import: rows read from a Raindrop backup (or a browser bookmarks file) by the page, sent here up to 500 at a time.
// Nothing is fetched from the web during an import; the links come in as plain bookmarks with their folders, tags, notes and highlights.
import { randomUUID } from 'node:crypto';
import { db } from './_lib/db.js';
import { answer, body, fail, json, str } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { ensureCollectionPath, reindex } from './_lib/items.js';
import { cleanTags } from '../shared/types.js';
import { normalizeUrl, shortName, siteOf, urlKey } from '../shared/url.js';

export const POST = (req: Request) => answer(async () => {
  await requireUser(req);
  const sql = db();
  const b = await body(req, 4_000_000);
  const rows: any[] = Array.isArray(b.rows) ? b.rows : [];
  if (rows.length > 500) throw fail('Send 500 rows or fewer at a time.', 400);
  const source = str(b.source, 30) || 'import';
  const paths = new Map<string, string>();
  const added: string[] = [];
  let skipped = 0, bad = 0;

  // Work out every address first, then ask once which of them are already saved.
  const ready: { r: any; url: string; key: string }[] = [];
  for (const r of rows) {
    try { const url = normalizeUrl(str(r?.url, 2000)); ready.push({ r, url, key: urlKey(url) }); } catch { bad++; }
  }
  const have = new Set<string>((await sql`select url_key from items where deleted_at is null and url_key = any(${ready.map((x) => x.key)}::text[])`).map((x) => x.url_key));

  for (const { r, url, key } of ready) {
    if (have.has(key)) { skipped++; continue; }
    have.add(key);
    const folder = str(r.folder, 400).trim();
    const unsorted = !folder || /^unsorted$/i.test(folder);
    const collection = unsorted ? null : await ensureCollectionPath(sql, folder.split(/\s*\/\s*/), paths);
    const created = Date.parse(str(r.created, 40));
    const saved = Number.isNaN(created) ? new Date().toISOString() : new Date(created).toISOString();
    const cover = /^https:\/\//.test(str(r.cover, 2000)) ? str(r.cover, 2000) : '';
    const id = randomUUID();
    await sql`insert into items (id, url, url_key, title, site, saved_at, status, kind, favorite, collection_id, tags, cover, excerpt, note, source)
      values (${id}, ${url}, ${key}, ${(str(r.title, 300).trim() === url ? '' : str(r.title, 300).trim()) || shortName(url)}, ${siteOf(url)}, ${saved}::timestamptz, ${unsorted ? 'inbox' : 'archive'}, 'bookmark',
        ${r.favorite === true}::boolean, ${collection}::uuid, ${cleanTags(r.tags)}::text[], ${cover}, ${str(r.excerpt, 400)}, ${str(r.note, 20_000)}, ${source})`;
    for (const h of (Array.isArray(r.highlights) ? r.highlights : []).slice(0, 300)) {
      const quote = str(h?.text, 4000).trim();
      if (!quote) continue;
      await sql`insert into highlights (id, item_id, quote, note, source, created_at)
        values (${randomUUID()}, ${id}, ${quote}, ${str(h?.note, 4000).trim()}, ${source}, ${saved}::timestamptz)`;
    }
    added.push(id);
  }
  await reindex(sql, added);
  return json({ added: added.length, skipped, bad });
});
