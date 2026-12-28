// Getting everything out again. Two files, both made on this device from what the app already holds:
// a CSV with everything (the same columns as a Raindrop backup, so Cairn or Raindrop can read it back)
// and a bookmarks HTML file that any browser can import. The Trash isn't included.
import type { Collection, Highlight, Item } from './types.js';

/** A collection's full path, like "Work / HVAC". Empty when the item is in no collection. */
export function folderPath(id: string | null, collections: Collection[]): string {
  const byId = new Map(collections.map((c) => [c.id, c]));
  const names: string[] = [];
  const seen = new Set<string>();
  for (let c = id ? byId.get(id) : undefined; c && !seen.has(c.id); c = c.parent_id ? byId.get(c.parent_id) : undefined) {
    seen.add(c.id);
    names.unshift(c.name);
  }
  return names.join(' / ');
}

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function toCsv(items: Item[], collections: Collection[], highlights: Highlight[]): string {
  const rows = [['id', 'title', 'note', 'excerpt', 'url', 'folder', 'tags', 'created', 'cover', 'highlights', 'favorite']];
  const byItem = new Map<string, Highlight[]>();
  for (const h of highlights) if (h.item_id) byItem.set(h.item_id, [...(byItem.get(h.item_id) ?? []), h]);
  for (const i of items) {
    const hl = (byItem.get(i.id) ?? []).map((h) => `Highlight:${h.quote}${h.note ? `\nNote:${h.note}` : ''}`).join('\n');
    rows.push([i.id, i.title, i.note, i.excerpt, i.url, folderPath(i.collection_id, collections) || 'Unsorted', i.tags.join(', '), i.saved_at, i.cover, hl, String(i.favorite)]);
  }
  // The mark at the front tells Excel the file is UTF-8.
  return `\uFEFF${rows.map((r) => r.map((v) => cell(v ?? '')).join(',')).join('\r\n')}\r\n`;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const seconds = (iso: string) => { const t = Date.parse(iso); return Number.isNaN(t) ? '' : ` ADD_DATE="${Math.floor(t / 1000)}"`; };

export function toBookmarksHtml(items: Item[], collections: Collection[]): string {
  const known = new Set(collections.map((c) => c.id));
  const links = (id: string | null, pad: string) => items
    .filter((i) => (i.collection_id && known.has(i.collection_id) ? i.collection_id : null) === id)
    .map((i) => `${pad}<DT><A HREF="${esc(i.url)}"${seconds(i.saved_at)}${i.tags.length ? ` TAGS="${esc(i.tags.join(','))}"` : ''}>${esc(i.title || i.url)}</A>${i.note ? `\n${pad}<DD>${esc(i.note)}` : ''}`);
  const done = new Set<string>();
  const folders = (parent: string | null, pad: string): string[] => collections
    .filter((c) => (c.parent_id && known.has(c.parent_id) ? c.parent_id : null) === parent && !done.has(c.id))
    .flatMap((c) => {
      done.add(c.id);
      return [`${pad}<DT><H3>${esc(c.name)}</H3>`, `${pad}<DL><p>`, ...folders(c.id, `${pad}  `), ...links(c.id, `${pad}  `), `${pad}</DL><p>`];
    });
  return ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', '<TITLE>Bookmarks</TITLE>', '<H1>Bookmarks</H1>',
    '<DL><p>', ...folders(null, '  '), ...links(null, '  '), '</DL><p>', ''].join('\n');
}
