import { describe, expect, it } from 'vitest';
import type { Collection, Item } from '../shared/types.js';
import { counts, flatten, moveId, niceDate, parseRoute, readTime, routeHash, routeKey, tagCounts, tree, visible, within } from '../src/lib/filter.js';

const item = (p: Partial<Item>): Item => ({
  id: p.id ?? Math.random().toString(36).slice(2), url: 'https://example.com', title: 'Untitled', site: 'example.com', author: '', published: '',
  saved_at: '2026-01-01T00:00:00.000Z', status: 'inbox', kind: 'bookmark', favorite: false, collection_id: null, tags: [], cover: '', excerpt: '',
  words: 0, progress: 0, note: '', remind_on: null, link_state: null, source: '', updated_at: '', deleted_at: null, ...p,
});
const col = (id: string, name: string, parent_id: string | null = null, sort = 0): Collection => ({ id, parent_id, name, color: '', sort, updated_at: '', deleted_at: null });

const cols = [col('w', 'Work'), col('h', 'HVAC', 'w'), col('m', 'Manuals', 'h'), col('o', 'Outdoors')];
const items = [
  item({ id: '1', title: 'Defrost cycle', status: 'inbox', tags: ['HVAC'], collection_id: 'h', saved_at: '2026-01-03T00:00:00.000Z', site: 'b.com' }),
  item({ id: '2', title: 'Elk odds', status: 'later', favorite: true, collection_id: 'o', saved_at: '2026-01-02T00:00:00.000Z', site: 'a.com' }),
  item({ id: '3', title: 'Board manual', status: 'archive', tags: ['hvac', 'manual'], collection_id: 'm', saved_at: '2026-01-01T00:00:00.000Z', site: 'c.com' }),
  item({ id: '4', title: 'Thrown away', deleted_at: '2026-01-04T00:00:00.000Z', tags: ['hvac'] }),
];
const ids = (list: Item[]) => list.map((i) => i.id);

describe('what the list shows', () => {
  it('filters by the menu', () => {
    expect(ids(visible(items, { kind: 'inbox' }))).toEqual(['1']);
    expect(ids(visible(items, { kind: 'later' }))).toEqual(['2']);
    expect(ids(visible(items, { kind: 'favorites' }))).toEqual(['2']);
    expect(ids(visible(items, { kind: 'archive' }))).toEqual(['3']);
    expect(ids(visible(items, { kind: 'all' }))).toEqual(['1', '2', '3']);
    expect(ids(visible(items, { kind: 'trash' }))).toEqual(['4']);
  });
  it('shows a collection with everything inside its sub-collections', () => {
    expect(ids(visible(items, { kind: 'collection', id: 'w' }, { collections: cols }))).toEqual(['1', '3']);
    expect(ids(visible(items, { kind: 'collection', id: 'm' }, { collections: cols }))).toEqual(['3']);
    expect([...within(cols, 'w')].sort()).toEqual(['h', 'm', 'w']);
  });
  it('matches tags whatever the capitals', () => {
    expect(ids(visible(items, { kind: 'tag', tag: 'hvac' }))).toEqual(['1', '3']);
  });
  it('searches the whole library, not just the open list, and adds what the server found in article text', () => {
    expect(ids(visible(items, { kind: 'inbox' }, { text: 'manual' }))).toEqual(['3']);
    expect(ids(visible(items, { kind: 'inbox' }, { text: 'DEFROST b.com' }))).toEqual(['1']);
    expect(ids(visible(items, { kind: 'inbox' }, { text: 'quokka', found: ['2'] }))).toEqual(['2']);
    expect(ids(visible(items, { kind: 'inbox' }, { text: 'thrown' }))).toEqual([]);
  });
  it('sorts three ways', () => {
    expect(ids(visible(items, { kind: 'all' }, { sort: 'saved' }))).toEqual(['1', '2', '3']);
    expect(ids(visible(items, { kind: 'all' }, { sort: 'title' }))).toEqual(['3', '1', '2']);
    expect(ids(visible(items, { kind: 'all' }, { sort: 'site' }))).toEqual(['2', '1', '3']);
  });
  it('follows a hand-picked order, with anything not placed yet on top (newest first)', () => {
    expect(ids(visible(items, { kind: 'all' }, { sort: 'custom', order: ['3', '1', '2'] }))).toEqual(['3', '1', '2']);
    expect(ids(visible(items, { kind: 'all' }, { sort: 'custom', order: ['3'] }))).toEqual(['1', '2', '3']);
    expect(ids(visible(items, { kind: 'all' }, { sort: 'custom', order: ['gone', '2', '4', '1'] }))).toEqual(['3', '2', '1']);
    expect(ids(visible(items, { kind: 'all' }, { sort: 'custom' }))).toEqual(['1', '2', '3']);
    // Searching ignores the hand-picked order.
    expect(ids(visible(items, { kind: 'all' }, { sort: 'custom', order: ['3', '1'], text: 'e' }))).toEqual(['1', '2', '3']);
  });
  it('moves one bookmark within an order', () => {
    const o = ['a', 'b', 'c', 'd'];
    expect(moveId(o, 'd', { target: 'b', after: false })).toEqual(['a', 'd', 'b', 'c']);
    expect(moveId(o, 'a', { target: 'c', after: true })).toEqual(['b', 'c', 'a', 'd']);
    expect(moveId(o, 'c', 'top')).toEqual(['c', 'a', 'b', 'd']);
    expect(moveId(o, 'b', 'bottom')).toEqual(['a', 'c', 'd', 'b']);
    expect(moveId(o, 'c', 'up')).toEqual(['a', 'c', 'b', 'd']);
    expect(moveId(o, 'c', 'down')).toEqual(['a', 'b', 'd', 'c']);
    expect(moveId(o, 'a', 'up')).toEqual(o);
    expect(moveId(o, 'd', 'down')).toEqual(o);
    expect(moveId(o, 'zzz', 'top')).toEqual(o);
    expect(moveId(o, 'a', { target: 'a', after: true })).toEqual(o);
  });
  it('names each list for its own order and sort', () => {
    expect(routeKey({ kind: 'favorites' })).toBe('favorites');
    expect(routeKey({ kind: 'collection', id: 'abc' })).toBe('c:abc');
    expect(routeKey({ kind: 'tag', tag: 'Heat Pump' })).toBe('tag:heat pump');
    expect(routeKey({ kind: 'trash' })).toBe('');
  });
  it('counts and tags leave the Trash out', () => {
    const c = counts(items);
    expect([c.inbox, c.later, c.favorites, c.archive, c.all]).toEqual([1, 1, 1, 1, 3]);
    expect(c.byCollection.get('h')).toBe(1);
    expect(tagCounts(items)).toEqual([{ tag: 'HVAC', n: 2 }, { tag: 'manual', n: 1 }]);
  });
  it('builds the collection tree and survives a missing parent or a loop', () => {
    expect(flatten(tree(cols)).map((n) => `${n.depth}${n.collection.name}`)).toEqual(['0Outdoors', '0Work', '1HVAC', '2Manuals']);
    expect(flatten(tree(cols), new Set(['w'])).map((n) => n.collection.name)).toEqual(['Outdoors', 'Work']);
    expect(tree([col('x', 'Orphan', 'gone')]).map((n) => n.collection.name)).toEqual(['Orphan']);
    expect(() => tree([col('a', 'A', 'b'), col('b', 'B', 'a')])).not.toThrow();
  });
  it('reads and writes the address bar', () => {
    for (const r of [{ kind: 'inbox' }, { kind: 'trash' }, { kind: 'collection', id: 'abc' }, { kind: 'tag', tag: 'heat pump/2' }] as const)
      expect(parseRoute(routeHash(r))).toEqual(r);
    expect(parseRoute('')).toEqual({ kind: 'inbox' });
    expect(parseRoute('#/nonsense')).toEqual({ kind: 'inbox' });
  });
  it('words dates and reading time plainly', () => {
    const now = new Date(2026, 10, 16, 20, 0);
    expect(niceDate(new Date(2026, 10, 16, 1, 0).toISOString(), now)).toBe('today');
    expect(niceDate(new Date(2026, 10, 15, 23, 0).toISOString(), now)).toBe('yesterday');
    expect(readTime(0)).toBe('');
    expect(readTime(100)).toBe('1 min');
    expect(readTime(2760)).toBe('12 min');
  });
});
