import { beforeAll, describe, expect, it } from 'vitest';
import * as collections from '../api/collections.js';
import * as importer from '../api/import.js';
import * as sync from '../api/sync.js';
import { call, freshDb, signedIn } from './helpers.js';

describe('collections and import', () => {
  let cookie = '';
  const state = async () => (await call(sync.GET, 'GET', '/api/sync', { cookie })).data;
  const make = (name: string, parent_id?: string) => call(collections.POST, 'POST', '/api/collections', { cookie, body: { name, parent_id } });
  const change = (id: string, patch: object) => call(collections.PATCH, 'PATCH', '/api/collections', { cookie, body: { id, patch } });
  const rows = [
    { url: 'https://example.com/hp', title: 'Heat pumps', folder: 'Work / HVAC', tags: ['hvac'], created: '2025-03-01T10:00:00.000Z', favorite: true, highlights: [{ text: 'Frost builds on the fins', note: 'remember' }] },
    { url: 'https://example.com/duct', title: 'Duct sizing', folder: 'Work / HVAC' },
    { url: 'https://example.com/elk', title: 'Elk odds', folder: 'Unsorted' },
    { url: 'nonsense here', title: 'Broken row' },
  ];

  beforeAll(async () => { await freshDb(); cookie = await signedIn(); });

  it('brings in folders as nested collections, with tags, favorites and highlights', async () => {
    const r = await call(importer.POST, 'POST', '/api/import', { cookie, body: { rows, source: 'raindrop' } });
    expect(r.data).toEqual({ added: 3, skipped: 0, bad: 1 });
    const s = await state();
    expect(s.collections.map((c: any) => c.name).sort()).toEqual(['HVAC', 'Work']);
    const work = s.collections.find((c: any) => c.name === 'Work'), hvac = s.collections.find((c: any) => c.name === 'HVAC');
    expect(hvac.parent_id).toBe(work.id);
    const hp = s.items.find((i: any) => i.title === 'Heat pumps');
    expect(hp).toMatchObject({ collection_id: hvac.id, status: 'archive', kind: 'bookmark', favorite: true, tags: ['hvac'], source: 'raindrop', saved_at: '2025-03-01T10:00:00.000Z' });
    expect(s.items.find((i: any) => i.title === 'Elk odds')).toMatchObject({ collection_id: null, status: 'inbox' });
    expect(s.highlights).toHaveLength(1);
    expect(s.highlights[0]).toMatchObject({ item_id: hp.id, quote: 'Frost builds on the fins', note: 'remember', source: 'raindrop' });
  });

  it('adds nothing the second time', async () => {
    const r = await call(importer.POST, 'POST', '/api/import', { cookie, body: { rows, source: 'raindrop' } });
    expect(r.data).toEqual({ added: 0, skipped: 3, bad: 1 });
    const s = await state();
    expect(s.items).toHaveLength(3);
    expect(s.collections).toHaveLength(2);
  });

  it('makes, renames and nests collections', async () => {
    const hunting = (await make('Hunting')).data.collection;
    const idaho = (await make('Idaho', hunting.id)).data.collection;
    expect(idaho.parent_id).toBe(hunting.id);
    expect((await change(idaho.id, { name: 'Idaho bear' })).data.collection.name).toBe('Idaho bear');
    expect((await make('   ')).status).toBe(400);
  });

  it('never lets a collection go inside itself or its own children', async () => {
    const s = await state();
    const hunting = s.collections.find((c: any) => c.name === 'Hunting'), idaho = s.collections.find((c: any) => c.name === 'Idaho bear');
    const r = await change(hunting.id, { parent_id: idaho.id });
    expect(r.status).toBe(400);
    expect(r.data.error).toBe("A collection can't go inside itself.");
    expect((await change(hunting.id, { parent_id: hunting.id })).status).toBe(400);
  });

  it('moves what is inside up one level when a collection is deleted', async () => {
    let s = await state();
    const work = s.collections.find((c: any) => c.name === 'Work'), hvac = s.collections.find((c: any) => c.name === 'HVAC');
    const sub = (await make('Manuals', hvac.id)).data.collection;
    await change(hvac.id, { deleted: true });
    s = await state();
    expect(s.collections.some((c: any) => c.id === hvac.id)).toBe(false);
    expect(s.collections.find((c: any) => c.id === sub.id).parent_id).toBe(work.id);
    expect(s.items.filter((i: any) => i.collection_id === work.id)).toHaveLength(2);
  });
});
