// Items (saved pages and bookmarks): reading rows, saving, changing, and keeping the search index current.
import { randomUUID } from 'node:crypto';
import type { Collection, Highlight, Item, ItemPatch } from '../../shared/types.js';
import { cleanTags, STATUSES } from '../../shared/types.js';
import { normalizeUrl, shortName, siteOf, urlKey } from '../../shared/url.js';
import type { Sql } from './db.js';
import { fail, isUuid, str } from './http.js';
import { clean, fetchPage, type Cleaned } from './page.js';

/** Every item column except the article text. */
export const META = `id, url, title, site, author, published, saved_at, status, kind, favorite, collection_id, tags, cover, excerpt,
  words, progress, note, to_char(remind_on, 'YYYY-MM-DD') as remind_on, link_state, source, updated_at, deleted_at`;

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : v ? new Date(String(v)).toISOString() : '');
const isoOrNull = (v: unknown): string | null => (v ? iso(v) : null);

export function toItem(r: any): Item {
  const it: Item = {
    id: r.id, url: r.url, title: r.title, site: r.site, author: r.author, published: r.published, saved_at: iso(r.saved_at),
    status: r.status, kind: r.kind, favorite: !!r.favorite, collection_id: r.collection_id ?? null, tags: r.tags ?? [],
    cover: r.cover, excerpt: r.excerpt, words: Number(r.words) || 0, progress: Number(r.progress) || 0, note: r.note,
    remind_on: r.remind_on ?? null, link_state: r.link_state ?? null, source: r.source, updated_at: iso(r.updated_at), deleted_at: isoOrNull(r.deleted_at),
  };
  if (typeof r.content === 'string') it.content = r.content;
  return it;
}

export const toCollection = (r: any): Collection => ({
  id: r.id, parent_id: r.parent_id ?? null, name: r.name, color: r.color, sort: Number(r.sort) || 0, updated_at: iso(r.updated_at), deleted_at: isoOrNull(r.deleted_at),
});

export const toHighlight = (r: any): Highlight => ({
  id: r.id, item_id: r.item_id ?? null, quote: r.quote, note: r.note, color: r.color, source: r.source,
  created_at: iso(r.created_at), updated_at: iso(r.updated_at), deleted_at: isoOrNull(r.deleted_at),
});

/** Rebuilds the search index for these items: title counts most, then site/author/tags, then notes and highlights, then the article. */
export async function reindex(sql: Sql, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await sql`update items set search =
      setweight(to_tsvector('english', title), 'A')
   || setweight(to_tsvector('english', site || ' ' || author || ' ' || array_to_string(tags, ' ')), 'B')
   || setweight(to_tsvector('english', note || ' ' || excerpt || ' ' || coalesce(
        (select string_agg(h.quote || ' ' || h.note, ' ') from highlights h where h.item_id = items.id and h.deleted_at is null), '')), 'C')
   || setweight(to_tsvector('english', left(content, 300000)), 'D')
   where id = any(${ids}::uuid[])`;
}

export interface SaveInput {
  id?: string; url: string; title?: string; tags?: unknown; collection_id?: string | null; status?: string;
  /** The page as the browser saw it (from the Clipper), so signed-in pages work. */
  html?: string; note?: string; source?: string;
  /** Skip fetching the page: keep it as a plain link. */
  bookmark?: boolean;
}

/** Fetches (or takes) the page and cleans it. Never throws: a page that can't be read comes back empty with a plain-words note. */
export async function readPage(url: string, html?: string): Promise<{ page: Cleaned | null; url: string; note?: string }> {
  try {
    const got = html ? { html, url } : await fetchPage(url);
    if (!got.html) return { page: null, url: got.url, note: 'That link isn\'t a web page (maybe a PDF or a picture), so it was saved as a bookmark.' };
    const page = await clean(got.html, got.url);
    if (!page.markdown.trim()) return { page: { ...page, markdown: '' }, url: got.url, note: 'No article text was found on that page, so it was saved as a bookmark.' };
    return { page, url: got.url };
  } catch (e: any) {
    return { page: null, url, note: `Couldn't read the page (${e?.message ?? 'error'}), so it was saved as a bookmark.` };
  }
}

/** Saves a link. The same page saved twice updates the one that's there. */
export async function saveItem(sql: Sql, input: SaveInput): Promise<{ item: Item; existed: boolean; note?: string }> {
  let url = '';
  try { url = normalizeUrl(str(input.url, 2000)); } catch (e: any) { throw fail(e.message, 400); }
  const tags = cleanTags(input.tags);
  const read = input.bookmark ? { page: null, url, note: undefined } : await readPage(url, input.html ? str(input.html, 4_000_000) : undefined);
  const page = read.page;
  // A redirect (short links, http to https) decides the address we keep, unless it led to a different site's sign-in wall.
  if (read.url && siteOf(read.url) === siteOf(url)) url = normalizeUrl(read.url);
  const key = urlKey(url);
  const content = page?.markdown ?? '';
  const existing = (await sql`select id from items where url_key = ${key} and deleted_at is null limit 1`)[0];

  if (existing) {
    await sql`update items set
        title = case when ${str(input.title, 300)} <> '' then ${str(input.title, 300)} when (title = '' or title = url or title = ${shortName(url)}) and ${page?.title || ''} <> '' then ${page?.title || ''} else title end,
        site = case when site = '' then ${siteOf(url)} else site end,
        author = case when author = '' then ${page?.author || ''} else author end,
        published = case when published = '' then ${page?.published || ''} else published end,
        excerpt = case when excerpt = '' then ${page?.excerpt || ''} else excerpt end,
        cover = case when cover = '' then ${page?.cover || ''} else cover end,
        content = case when ${content} <> '' then ${content} else content end,
        words = case when ${content} <> '' then ${page?.words ?? 0}::int else words end,
        kind = case when ${content} <> '' then 'article' else kind end,
        tags = (select coalesce(array_agg(distinct t), '{}') from unnest(tags || ${tags}::text[]) t),
        updated_at = now()
      where id = ${existing.id}`;
    await reindex(sql, [existing.id]);
    const row = (await sql.query(`select ${META} from items where id = $1`, [existing.id]))[0];
    return { item: toItem(row), existed: true, note: read.note };
  }

  const id = isUuid(input.id) ? input.id : randomUUID();
  const status = (STATUSES as readonly string[]).includes(input.status ?? '') ? input.status! : 'inbox';
  const collection = isUuid(input.collection_id) ? input.collection_id : null;
  await sql`insert into items (id, url, url_key, title, site, author, published, status, kind, collection_id, tags, cover, excerpt, words, content, note, source)
    values (${id}, ${url}, ${key}, ${str(input.title, 300) || page?.title || shortName(url)}, ${siteOf(url)}, ${page?.author || ''}, ${page?.published || ''},
      ${status}, ${content ? 'article' : 'bookmark'}, ${collection}, ${tags}::text[], ${page?.cover || ''}, ${page?.excerpt || ''}, ${page?.words ?? 0}::int,
      ${content}, ${str(input.note, 4000)}, ${str(input.source, 30) || 'web'})`;
  await reindex(sql, [id]);
  const row = (await sql.query(`select ${META} from items where id = $1`, [id]))[0];
  return { item: toItem(row), existed: false, note: read.note };
}

/** Changes the same fields on one or many items. Unknown fields are ignored. */
export async function patchItems(sql: Sql, ids: string[], patch: ItemPatch): Promise<Item[]> {
  const list = ids.filter(isUuid).slice(0, 500);
  if (!list.length) return [];
  const set: string[] = [];
  const params: unknown[] = [list];
  const add = (sqlText: string, value: unknown) => { params.push(value); set.push(sqlText.replace('?', `$${params.length}`)); };
  if (patch.status !== undefined) {
    if (!(STATUSES as readonly string[]).includes(patch.status)) throw fail('Unknown status.', 400);
    add('status = ?', patch.status);
  }
  if (patch.favorite !== undefined) add('favorite = ?::boolean', !!patch.favorite);
  if (patch.collection_id !== undefined) add('collection_id = ?::uuid', isUuid(patch.collection_id) ? patch.collection_id : null);
  if (patch.tags !== undefined) add('tags = ?::text[]', cleanTags(patch.tags));
  if (patch.title !== undefined) add('title = ?', str(patch.title, 300).trim() || 'Untitled');
  if (patch.note !== undefined) add('note = ?', str(patch.note, 20_000));
  if (patch.remind_on !== undefined) add('remind_on = ?::date', /^\d{4}-\d{2}-\d{2}$/.test(String(patch.remind_on)) ? patch.remind_on : null);
  if (patch.progress !== undefined) add('progress = ?::real', Math.min(1, Math.max(0, Number(patch.progress) || 0)));
  if (patch.deleted !== undefined) set.push(patch.deleted ? 'deleted_at = now()' : 'deleted_at = null');
  if (!set.length) return [];
  let rows: any[];
  try {
    rows = await sql.query(`update items set ${set.join(', ')}, updated_at = now() where id = any($1::uuid[]) returning ${META}`, params);
  } catch (e: any) {
    if (/items_url_key/.test(String(e?.message))) throw fail('That page is already saved, so it can\'t be put back from the Trash. Delete the other copy first.', 409);
    throw e;
  }
  if (patch.tags !== undefined || patch.title !== undefined || patch.note !== undefined) await reindex(sql, list);
  return rows.map(toItem);
}

/** Finds or makes the collections for a folder path like ["Work", "HVAC"] and returns the last one's id. */
export async function ensureCollectionPath(sql: Sql, parts: string[], cache: Map<string, string>): Promise<string | null> {
  let parent: string | null = null;
  let path = '';
  for (const raw of parts) {
    const name = raw.trim().slice(0, 120);
    if (!name) continue;
    path += `/${name.toLowerCase()}`;
    let id = cache.get(path);
    if (!id) {
      const found = (await sql`select id from collections where deleted_at is null and lower(name) = ${name.toLowerCase()}
        and parent_id is not distinct from ${parent}::uuid limit 1`)[0];
      id = found?.id as string | undefined;
      if (!id) {
        id = randomUUID();
        await sql`insert into collections (id, parent_id, name) values (${id}, ${parent}::uuid, ${name})`;
      }
      cache.set(path, id);
    }
    parent = id;
  }
  return parent;
}
