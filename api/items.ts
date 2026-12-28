// Items: save a link, read one (with its article text), search, and change one or many.
import { db } from './_lib/db.js';
import { answer, bad, body, fail, isUuid, json, str } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { META, patchItems, readPage, reindex, saveItem, toItem } from './_lib/items.js';
import { ORDER_KEY, shortName } from '../shared/url.js';

/** ?id= one item with its article text. ?q= the ids that match a search, best first. */
export const GET = (req: Request) => answer(async () => {
  await requireUser(req);
  const sql = db();
  const p = new URL(req.url).searchParams;
  const id = p.get('id');
  if (id) {
    if (!isUuid(id)) throw fail('Not found.', 404);
    const row = (await sql.query(`select ${META}, content from items where id = $1`, [id]))[0];
    if (!row) throw fail('Not found.', 404);
    return json({ item: toItem(row) });
  }
  const q = (p.get('q') ?? '').trim().slice(0, 200);
  if (!q) return json({ ids: [] });
  const rows = await sql`select id from items where deleted_at is null and search @@ websearch_to_tsquery('english', ${q})
    order by ts_rank(search, websearch_to_tsquery('english', ${q})) desc, saved_at desc limit 300`;
  return json({ ids: rows.map((r) => r.id) });
});

export const POST = (req: Request) => answer(async () => {
  await requireUser(req);
  const sql = db();
  const b = await body(req, 5_000_000);

  if (b.action === 'save' || !b.action) {
    if (!str(b.url, 2000).trim()) throw fail('Paste a link to save.', 400);
    return json(await saveItem(sql, b));
  }

  // "Get the article text" for something saved as a plain bookmark (or to refresh an article).
  if (b.action === 'refetch') {
    if (!isUuid(b.id)) throw fail('Not found.', 404);
    const cur = (await sql`select id, url from items where id = ${b.id} and deleted_at is null`)[0];
    if (!cur) throw fail('Not found.', 404);
    const { page, note } = await readPage(cur.url);
    if (page?.markdown) {
      await sql`update items set content = ${page.markdown}, words = ${page.words}::int, kind = 'article',
          title = case when (title = '' or title = url or title = ${shortName(cur.url)}) and ${page.title} <> '' then ${page.title} else title end,
          site = case when site = '' then ${page.site} else site end,
          author = case when author = '' then ${page.author} else author end,
          published = case when published = '' then ${page.published} else published end,
          excerpt = case when excerpt = '' then ${page.excerpt} else excerpt end,
          cover = case when cover = '' then ${page.cover} else cover end,
          updated_at = now()
        where id = ${b.id}`;
      await reindex(sql, [b.id]);
    }
    const row = (await sql.query(`select ${META}, content from items where id = $1`, [b.id]))[0];
    return json({ item: toItem(row), note: page?.markdown ? undefined : note ?? 'No article text was found on that page.' });
  }

  // A hand-picked order for one list (Favorites, a collection…): the ids, top first. Kept in settings, one entry per list.
  if (b.action === 'order') {
    const list = str(b.list, 80);
    if (!ORDER_KEY.test(list)) throw fail('Unknown list.', 400);
    const ids = (Array.isArray(b.ids) ? b.ids : []).filter(isUuid).slice(0, 5000);
    const rows = await sql`insert into settings (key, value) values ('orders', jsonb_build_object(${list}::text, ${JSON.stringify(ids)}::jsonb))
      on conflict (key) do update set value = settings.value || excluded.value, updated_at = now() returning value`;
    return json({ orders: rows[0].value });
  }

  return bad('Unknown action.');
});

export const PATCH = (req: Request) => answer(async () => {
  await requireUser(req);
  const b = await body(req);
  const ids = Array.isArray(b.ids) ? b.ids : [];
  if (ids.length > 500) throw fail('Change 500 or fewer at a time.', 400);
  const items = await patchItems(db(), ids, b.patch && typeof b.patch === 'object' ? b.patch : {});
  return json({ items });
});
