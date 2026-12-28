import { beforeAll, describe, expect, it } from 'vitest';
import * as items from '../api/items.js';
import * as sync from '../api/sync.js';
import { call, freshDb, signedIn, stubWeb } from './helpers.js';

describe('saving and changing items', () => {
  let cookie = '';
  const save = (url: string, extra: object = {}) => call(items.POST, 'POST', '/api/items', { cookie, body: { action: 'save', url, ...extra } });
  const all = async () => (await call(sync.GET, 'GET', '/api/sync', { cookie })).data.items as any[];

  beforeAll(async () => {
    await freshDb();
    cookie = await signedIn();
    stubWeb({
      'https://www.example.com/slow-page-with-no-title': () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); },
      'https://example.com/missing-home': () => new Response('gone', { status: 404 }),
      'https://example.com/missing': () => new Response('gone', { status: 404 }),
      'https://example.com/manual.pdf': () => new Response('%PDF', { status: 200, headers: { 'content-type': 'application/pdf' } }),
      'https://example.com/slow': () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); },
      'https://example.com/hop': () => new Response(null, { status: 302, headers: { location: 'http://192.168.1.1/admin' } }),
      'https://example.com/empty': () => new Response('<html><head><title>Nothing here</title></head><body></body></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    });
  });

  it('saves a page as an article with its facts', async () => {
    const r = await save('example.com/defrost', { tags: ['HVAC', '#heat-pump', 'hvac'] });
    expect(r.status).toBe(200);
    expect(r.data.existed).toBe(false);
    expect(r.data.item).toMatchObject({ url: 'https://example.com/defrost', kind: 'article', status: 'inbox', title: 'How heat pumps defrost', site: 'example.com', tags: ['HVAC', 'heat-pump'], cover: 'https://example.com/cover.jpg' });
    expect(r.data.item.words).toBeGreaterThan(100);
    expect(r.data.item.content).toBeUndefined();
    expect(await all()).toHaveLength(1);
  });

  it('gives the article text only when one item is asked for', async () => {
    const id = (await all())[0].id;
    const one = await call(items.GET, 'GET', `/api/items?id=${id}`, { cookie });
    expect(one.data.item.content).toContain('reverses the valve');
    expect(one.data.item.content).not.toContain('Copyright');
  });

  it('updates the one it has when the same page is saved again', async () => {
    const r = await save('https://www.example.com/defrost/?utm_source=newsletter#top', { tags: ['winter'] });
    expect(r.data.existed).toBe(true);
    expect(r.data.item.tags.sort()).toEqual(['HVAC', 'heat-pump', 'winter']);
    expect(await all()).toHaveLength(1);
  });

  it('keeps a link it cannot read as a plain bookmark, with a note', async () => {
    for (const url of ['https://example.com/missing', 'https://example.com/manual.pdf', 'https://example.com/slow', 'http://192.168.1.1/', 'https://example.com/hop', 'https://example.com/empty']) {
      const r = await save(url);
      expect(r.status, url).toBe(200);
      expect(r.data.item.kind, url).toBe('bookmark');
      expect(r.data.note, url).toMatch(/saved as a bookmark/);
    }
    expect(await all()).toHaveLength(7);
  });

  it('refuses something that is not a link, in plain words', async () => {
    const r = await save('not a link');
    expect(r.status).toBe(400);
    expect(r.data.error).toBe("That doesn't look like a web address.");
  });

  it('changes several at once and reports them in the next sync', async () => {
    const before = (await call(sync.GET, 'GET', '/api/sync', { cookie })).data;
    const ids = [before.items.find((i: any) => i.kind === 'article').id, before.items.find((i: any) => i.url.endsWith('/manual.pdf')).id];
    const r = await call(items.PATCH, 'PATCH', '/api/items', { cookie, body: { ids, patch: { favorite: true, tags: ['read me'], status: 'later', nonsense: 1 } } });
    expect(r.data.items).toHaveLength(2);
    for (const it of r.data.items) expect(it).toMatchObject({ favorite: true, tags: ['read me'], status: 'later' });
    const since = (await call(sync.GET, 'GET', `/api/sync?since=${encodeURIComponent(before.now)}`, { cookie })).data;
    const changed = since.items.filter((i: any) => i.favorite).map((i: any) => i.id);
    expect(changed.sort()).toEqual([...ids].sort());
    const later = new Date(Date.parse(since.now) + 60_000).toISOString();
    expect((await call(sync.GET, 'GET', `/api/sync?since=${encodeURIComponent(later)}`, { cookie })).data.items).toEqual([]);
  });

  it('refuses an unknown status', async () => {
    const id = (await all())[0].id;
    expect((await call(items.PATCH, 'PATCH', '/api/items', { cookie, body: { ids: [id], patch: { status: 'bogus' } } })).status).toBe(400);
  });

  it('moves a deleted item to the Trash, not out of the database', async () => {
    const before = (await call(sync.GET, 'GET', '/api/sync', { cookie })).data;
    const gone = before.items.find((i: any) => i.url.endsWith('/missing'));
    await call(items.PATCH, 'PATCH', '/api/items', { cookie, body: { ids: [gone.id], patch: { deleted: true } } });
    expect((await all()).some((i) => i.id === gone.id)).toBe(false);
    const since = (await call(sync.GET, 'GET', `/api/sync?since=${encodeURIComponent(before.now)}`, { cookie })).data;
    expect(since.items.find((i: any) => i.id === gone.id).deleted_at).toBeTruthy();
    // The same address can be saved fresh while the old copy sits in the Trash.
    expect((await save('https://example.com/missing')).data.existed).toBe(false);
    // …and then the trashed copy can't come back on top of it.
    expect((await call(items.PATCH, 'PATCH', '/api/items', { cookie, body: { ids: [gone.id], patch: { deleted: false } } })).status).toBe(409);
  });

  it('finds an item by a word that is only in the article text, a tag, or the title', async () => {
    const find = async (q: string) => (await call(items.GET, 'GET', `/api/items?q=${encodeURIComponent(q)}`, { cookie })).data.ids as string[];
    const article = (await all()).find((i) => i.kind === 'article')!;
    expect(await find('quokka')).toEqual([article.id]);
    expect(await find('defrosting')).toContain(article.id); // word forms match
    expect(await find('"read me"')).toContain(article.id);
    expect(await find('zzzznothing')).toEqual([]);
    expect(await find("o'brien & (sons")).toEqual([]); // odd punctuation never errors
  });

  it('gets the article text later for a plain bookmark', async () => {
    const r = await save('https://example.com/later-read', { bookmark: true });
    expect(r.data.item.kind).toBe('bookmark');
    const got = await call(items.POST, 'POST', '/api/items', { cookie, body: { action: 'refetch', id: r.data.item.id } });
    expect(got.data.item.kind).toBe('article');
    expect(got.data.item.content).toContain('reverses the valve');
  });

  it('names an unreadable page by its site, not the whole address', async () => {
    const r = await save('https://www.example.com/slow-page-with-no-title/?utm_source=x');
    expect(r.data.item.kind).toBe('bookmark');
    expect(r.data.item.title).toBe('example.com/slow-page-with-no-title');
    const home = await save('https://example.com/missing-home');
    expect(home.data.item.title).toBe('example.com/missing-home');
  });

  it('renames a bookmark and keeps the new name when the page is fetched again', async () => {
    const r = await save('https://example.com/renamed', { bookmark: true });
    expect(r.data.item.title).toBe('example.com/renamed');
    await call(items.PATCH, 'PATCH', '/api/items', { cookie, body: { ids: [r.data.item.id], patch: { title: 'My name for it' } } });
    const again = await call(items.POST, 'POST', '/api/items', { cookie, body: { action: 'refetch', id: r.data.item.id } });
    expect(again.data.item.title).toBe('My name for it');
    expect((await save('https://example.com/renamed')).data.item.title).toBe('My name for it');
  });

  it('takes the page title when a plain bookmark that was never renamed gets its article text', async () => {
    const r = await save('https://example.com/untouched', { bookmark: true });
    const got = await call(items.POST, 'POST', '/api/items', { cookie, body: { action: 'refetch', id: r.data.item.id } });
    expect(got.data.item.title).toBe('How heat pumps defrost');
  });

  it('keeps a hand-picked order per list and hands it back in every sync', async () => {
    const list = await all();
    const [a, b, c] = list.map((i) => i.id);
    const set = (name: string, ids: unknown) => call(items.POST, 'POST', '/api/items', { cookie, body: { action: 'order', list: name, ids } });
    expect((await set('favorites', [c, a, b])).data.orders).toEqual({ favorites: [c, a, b] });
    expect((await set('inbox', [b, 'not-an-id', a])).data.orders).toEqual({ favorites: [c, a, b], inbox: [b, a] });
    expect((await set('favorites', [a])).data.orders.favorites).toEqual([a]);
    const first = (await call(sync.GET, 'GET', '/api/sync', { cookie })).data;
    expect(first.orders).toEqual({ favorites: [a], inbox: [b, a] });
    const since = (await call(sync.GET, 'GET', `/api/sync?since=${encodeURIComponent(first.now)}`, { cookie })).data;
    expect(since.orders).toEqual({ favorites: [a], inbox: [b, a] });
    expect((await set('trash', [a])).status).toBe(400);
    expect((await set('settings', [a])).status).toBe(400);
  });

  it('needs a sign-in for every call', async () => {
    expect((await call(items.POST, 'POST', '/api/items', { body: { action: 'save', url: 'https://example.com/x' } })).status).toBe(401);
    expect((await call(items.PATCH, 'PATCH', '/api/items', { body: { ids: [], patch: {} } })).status).toBe(401);
    expect((await call(items.GET, 'GET', '/api/items?q=x')).status).toBe(401);
  });
});
