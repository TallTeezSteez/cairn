// Pure helpers that decide what the list shows. No network, no React: easy to test.
import type { Collection, Item } from '../../shared/types.js';
import type { Sort } from './prefs.js';

export type Route =
  | { kind: 'inbox' | 'later' | 'favorites' | 'archive' | 'all' | 'trash' }
  | { kind: 'collection'; id: string }
  | { kind: 'tag'; tag: string };

export function parseRoute(hash: string): Route {
  const [, a, ...rest] = hash.replace(/^#/, '').split('/');
  const b = rest.join('/');
  if (a === 'c' && b) return { kind: 'collection', id: b };
  if (a === 'tag' && b) return { kind: 'tag', tag: decodeURIComponent(b) };
  if (a === 'later' || a === 'favorites' || a === 'archive' || a === 'all' || a === 'trash') return { kind: a };
  return { kind: 'inbox' };
}

export function routeHash(r: Route): string {
  if (r.kind === 'collection') return `#/c/${r.id}`;
  if (r.kind === 'tag') return `#/tag/${encodeURIComponent(r.tag)}`;
  return `#/${r.kind}`;
}

/** The name a list's hand-picked order (and its own sort pick) is kept under. Empty for the Trash. */
export function routeKey(r: Route): string {
  if (r.kind === 'collection') return `c:${r.id}`;
  if (r.kind === 'tag') return `tag:${r.tag.toLowerCase()}`;
  return r.kind === 'trash' ? '' : r.kind;
}

export interface TreeNode { collection: Collection; depth: number; children: TreeNode[] }

/** Collections as a tree, each level sorted by its own order then name. A collection whose parent is gone sits at the top. */
export function tree(collections: Collection[]): TreeNode[] {
  const live = collections.filter((c) => !c.deleted_at);
  const ids = new Set(live.map((c) => c.id));
  const kids = new Map<string | null, Collection[]>();
  for (const c of live) {
    const p = c.parent_id && ids.has(c.parent_id) ? c.parent_id : null;
    kids.set(p, [...(kids.get(p) ?? []), c]);
  }
  const build = (parent: string | null, depth: number, seen: Set<string>): TreeNode[] =>
    (kids.get(parent) ?? [])
      .filter((c) => !seen.has(c.id))
      .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))
      .map((c) => ({ collection: c, depth, children: build(c.id, depth + 1, new Set([...seen, c.id])) }));
  return build(null, 0, new Set());
}

/** A flat list of the tree, top to bottom, for dropdowns and for drawing rows. */
export function flatten(nodes: TreeNode[], folded: Set<string> = new Set()): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (list: TreeNode[]) => { for (const n of list) { out.push(n); if (!folded.has(n.collection.id)) walk(n.children); } };
  walk(nodes);
  return out;
}

/** The ids of a collection and everything inside it. */
export function within(collections: Collection[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of collections) if (!c.deleted_at && c.parent_id && out.has(c.parent_id) && !out.has(c.id)) { out.add(c.id); grew = true; }
  }
  return out;
}

const matchesText = (it: Item, words: string[]): boolean => {
  const hay = `${it.title} ${it.site} ${it.url} ${it.tags.join(' ')} ${it.note} ${it.excerpt}`.toLowerCase();
  return words.every((w) => hay.includes(w));
};

export interface ViewOpts {
  text?: string; sort?: Sort; collections?: Collection[];
  /** ids the server's full-text search matched, best first */
  found?: string[];
  /** this list's hand-picked order (ids, top first), used when sort is 'custom' */
  order?: string[];
}

/** The items a route shows. With search text, the whole library is searched (not only the open route). */
export function visible(items: Item[], route: Route, opts: ViewOpts = {}): Item[] {
  const text = (opts.text ?? '').trim().toLowerCase();
  let list: Item[];
  if (route.kind === 'trash') list = items.filter((i) => i.deleted_at);
  else {
    const live = items.filter((i) => !i.deleted_at);
    if (text) {
      const words = text.split(/\s+/);
      const found = new Map((opts.found ?? []).map((id, n) => [id, n]));
      list = live.filter((i) => matchesText(i, words) || found.has(i.id));
      // Local matches (title, site, tag) first in the chosen order, then what only the article text matched, best first.
      const local = list.filter((i) => matchesText(i, words));
      const deep = list.filter((i) => !matchesText(i, words)).sort((a, b) => found.get(a.id)! - found.get(b.id)!);
      return [...sortItems(local, opts.sort === 'custom' ? 'saved' : opts.sort), ...deep];
    }
    if (route.kind === 'inbox' || route.kind === 'later' || route.kind === 'archive') list = live.filter((i) => i.status === route.kind);
    else if (route.kind === 'favorites') list = live.filter((i) => i.favorite);
    else if (route.kind === 'collection') { const ids = within(opts.collections ?? [], route.id); list = live.filter((i) => i.collection_id && ids.has(i.collection_id)); }
    else if (route.kind === 'tag') { const t = route.tag.toLowerCase(); list = live.filter((i) => i.tags.some((x) => x.toLowerCase() === t)); }
    else list = live;
  }
  return sortItems(list, opts.sort, opts.order);
}

/** 'custom' = the hand-picked order. Anything not placed yet (saved since) sits on top, newest first. */
export function sortItems(list: Item[], sort: Sort = 'saved', order: string[] = []): Item[] {
  const out = [...list];
  if (sort === 'custom') {
    const at = new Map(order.map((id, n) => [id, n]));
    out.sort((a, b) => {
      const x = at.get(a.id), y = at.get(b.id);
      if (x === undefined && y === undefined) return b.saved_at.localeCompare(a.saved_at);
      if (x === undefined) return -1;
      if (y === undefined) return 1;
      return x - y;
    });
  } else if (sort === 'title') out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  else if (sort === 'site') out.sort((a, b) => a.site.localeCompare(b.site) || b.saved_at.localeCompare(a.saved_at));
  else out.sort((a, b) => b.saved_at.localeCompare(a.saved_at));
  return out;
}

export function counts(items: Item[]): { inbox: number; later: number; favorites: number; archive: number; all: number; byCollection: Map<string, number> } {
  const c = { inbox: 0, later: 0, favorites: 0, archive: 0, all: 0, byCollection: new Map<string, number>() };
  for (const i of items) {
    if (i.deleted_at) continue;
    c.all++;
    c[i.status]++;
    if (i.favorite) c.favorites++;
    if (i.collection_id) c.byCollection.set(i.collection_id, (c.byCollection.get(i.collection_id) ?? 0) + 1);
  }
  return c;
}

/** Tags with how many items carry each, most used first. Same tag in different capitals counts once. */
export function tagCounts(items: Item[]): { tag: string; n: number }[] {
  const m = new Map<string, { tag: string; n: number }>();
  for (const i of items) {
    if (i.deleted_at) continue;
    for (const t of i.tags) { const k = t.toLowerCase(); const e = m.get(k); if (e) e.n++; else m.set(k, { tag: t, n: 1 }); }
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
}

/** "12 min" from a word count (230 words a minute). Empty for a plain bookmark. */
export const readTime = (words: number): string => (words > 0 ? `${Math.max(1, Math.round(words / 230))} min` : '');

/** "today", "yesterday", "Mar 4", "Mar 4, 2025". */
export function niceDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'yesterday';
  return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Moves one id within a list of ids: before or after `target`, or to an end. Returns the new list. */
export function moveId(ids: string[], id: string, to: { target: string; after: boolean } | 'top' | 'bottom' | 'up' | 'down'): string[] {
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  const rest = ids.filter((x) => x !== id);
  let at: number;
  if (to === 'top') at = 0;
  else if (to === 'bottom') at = rest.length;
  else if (to === 'up') at = Math.max(0, from - 1);
  else if (to === 'down') at = Math.min(rest.length, from + 1);
  else {
    const t = rest.indexOf(to.target);
    if (t < 0) return ids;
    at = to.after ? t + 1 : t;
  }
  rest.splice(at, 0, id);
  return rest;
}
