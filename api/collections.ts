// Collections: folders for bookmarks, inside each other as deep as you like.
import { randomUUID } from 'node:crypto';
import { db } from './_lib/db.js';
import { answer, body, fail, isUuid, json, str } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { toCollection } from './_lib/items.js';

export const POST = (req: Request) => answer(async () => {
  await requireUser(req);
  const sql = db();
  const b = await body(req, 4000);
  const name = str(b.name, 120).trim();
  if (!name) throw fail('Give the collection a name.', 400);
  const parent = isUuid(b.parent_id) ? b.parent_id : null;
  if (parent && !(await sql`select 1 from collections where id = ${parent} and deleted_at is null`)[0]) throw fail('That parent collection is gone.', 404);
  const id = isUuid(b.id) ? b.id : randomUUID();
  const rows = await sql`insert into collections (id, parent_id, name, color, sort)
    values (${id}, ${parent}::uuid, ${name}, ${str(b.color, 20)}, (select coalesce(max(sort), 0) + 1 from collections))
    returning *`;
  return json({ collection: toCollection(rows[0]) });
});

/** { id, patch: { name?, parent_id?, color?, sort?, deleted? } }. Deleting moves what's inside up one level. */
export const PATCH = (req: Request) => answer(async () => {
  await requireUser(req);
  const sql = db();
  const b = await body(req, 4000);
  if (!isUuid(b.id)) throw fail('Not found.', 404);
  const cur = (await sql`select * from collections where id = ${b.id} and deleted_at is null`)[0];
  if (!cur) throw fail('Not found.', 404);
  const p = b.patch && typeof b.patch === 'object' ? b.patch : {};

  if (p.deleted === true) {
    await sql`update items set collection_id = ${cur.parent_id}::uuid, updated_at = now() where collection_id = ${b.id}`;
    await sql`update collections set parent_id = ${cur.parent_id}::uuid, updated_at = now() where parent_id = ${b.id} and deleted_at is null`;
    const rows = await sql`update collections set deleted_at = now(), updated_at = now() where id = ${b.id} returning *`;
    return json({ collection: toCollection(rows[0]) });
  }

  if (p.parent_id !== undefined) {
    const parent = isUuid(p.parent_id) ? p.parent_id : null;
    if (parent) {
      // Walk up from the new parent: meeting this collection on the way means it would end up inside itself.
      const up = await sql`with recursive up as (
          select id, parent_id from collections where id = ${parent}
          union all select c.id, c.parent_id from collections c join up on c.id = up.parent_id)
        select id from up`;
      if (!up.length) throw fail('That parent collection is gone.', 404);
      if (up.some((r) => r.id === b.id)) throw fail('A collection can\'t go inside itself.', 400);
    }
    await sql`update collections set parent_id = ${parent}::uuid, updated_at = now() where id = ${b.id}`;
  }
  if (p.name !== undefined) {
    const name = str(p.name, 120).trim();
    if (!name) throw fail('Give the collection a name.', 400);
    await sql`update collections set name = ${name}, updated_at = now() where id = ${b.id}`;
  }
  if (p.color !== undefined) await sql`update collections set color = ${str(p.color, 20)}, updated_at = now() where id = ${b.id}`;
  if (p.sort !== undefined) await sql`update collections set sort = ${Number(p.sort) || 0}::int, updated_at = now() where id = ${b.id}`;
  const rows = await sql`select * from collections where id = ${b.id}`;
  return json({ collection: toCollection(rows[0]) });
});
