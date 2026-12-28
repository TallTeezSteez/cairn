import { parseHTML } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { folderPath, toBookmarksHtml, toCsv } from '../shared/export.js';
import { fromCsv } from '../shared/raindrop.js';
import type { Collection, Highlight, Item } from '../shared/types.js';

const col = (id: string, name: string, parent_id: string | null = null): Collection => ({ id, name, parent_id, color: '', sort: 0, updated_at: '', deleted_at: null });
const item = (p: Partial<Item>): Item => ({
  id: 'a', url: 'https://example.com', title: 'Example', site: '', author: '', published: '', saved_at: '2026-11-18T10:00:00.000Z', status: 'inbox', kind: 'bookmark',
  favorite: false, collection_id: null, tags: [], cover: '', excerpt: '', words: 0, progress: 0, note: '', remind_on: null, link_state: null, source: '', updated_at: '', deleted_at: null, ...p,
});
const hl = (item_id: string, quote: string, note = ''): Highlight => ({ id: quote, item_id, quote, note, color: '', source: '', created_at: '', updated_at: '', deleted_at: null });

const COLS = [col('w', 'Work'), col('h', 'HVAC', 'w')];
const ITEMS = [
  item({ id: '1', url: 'https://example.com/hp?a=1&b=2', title: 'Heat pumps, "explained" <b>', note: 'line one\nline "two"', collection_id: 'h', tags: ['hvac', 'heat pump'], favorite: true, cover: 'https://example.com/c.jpg' }),
  item({ id: '2', url: 'https://example.com/elk', title: 'Elk odds' }),
  item({ id: '3', url: 'https://example.com/lost', title: 'Its collection is gone', collection_id: 'missing' }),
];

describe('export', () => {
  it('writes a CSV that reads back the same', () => {
    const rows = fromCsv(toCsv(ITEMS, COLS, [hl('1', 'Frost builds on the fins', 'remember this'), hl('1', 'Second one')]));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      url: 'https://example.com/hp?a=1&b=2', title: 'Heat pumps, "explained" <b>', note: 'line one\nline "two"', folder: 'Work / HVAC', tags: ['hvac', 'heat pump'],
      favorite: true, created: '2026-11-18T10:00:00.000Z', cover: 'https://example.com/c.jpg',
      highlights: [{ text: 'Frost builds on the fins', note: 'remember this' }, { text: 'Second one' }],
    });
    expect(rows[1]).toMatchObject({ url: 'https://example.com/elk', folder: 'Unsorted', favorite: false, highlights: [] });
    expect(rows[2].folder).toBe('Unsorted');
  });
  // linkedom keeps attribute names as written; browsers don't mind the case.
  it('writes a browser bookmarks file with every link once, in its folder', () => {
    const { document } = parseHTML(toBookmarksHtml(ITEMS, COLS));
    const links = [...document.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('HREF')).sort()).toEqual(ITEMS.map((i) => i.url).sort());
    expect(links.find((a) => a.getAttribute('HREF')!.includes('/hp'))!.textContent).toBe('Heat pumps, "explained" <b>');
    expect([...document.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Work', 'HVAC']);
  });
  it('does not hang when two collections point at each other', () => {
    const loop = [col('a', 'A', 'b'), col('b', 'B', 'a')];
    expect(folderPath('a', loop)).toBe('B / A');
    expect(toBookmarksHtml([], loop)).toContain('</DL>');
  });
});
