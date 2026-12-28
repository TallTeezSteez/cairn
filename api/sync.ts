// One call that brings a device up to date: everything (first time), or only what changed since its last sync.
// Deleted rows come along in a "since" sync so the device can drop them. Article text is never in here.
import { db, getSetting } from './_lib/db.js';
import { answer, json } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { META, toCollection, toHighlight, toItem } from './_lib/items.js';

export const GET = (req: Request) => answer(async () => {
  await requireUser(req);
  const sql = db();
  const params = new URL(req.url).searchParams;
  // ?trash=1: only what's in the Trash (deleted items), newest first.
  if (params.get('trash')) {
    const rows = await sql.query(`select ${META} from items where deleted_at is not null order by deleted_at desc limit 2000`);
    return json({ items: rows.map(toItem) });
  }
  const raw = params.get('since');
  const sinceMs = raw ? Date.parse(raw) : NaN;
  // Take the clock first, and look back 5 s past "since", so a change landing mid-sync is never missed.
  const now = (await sql`select now() as now`)[0].now as Date;
  const orders = (await getSetting<Record<string, string[]>>('orders')) ?? {};
  if (Number.isNaN(sinceMs)) {
    const [items, collections, highlights] = await Promise.all([
      sql.query(`select ${META} from items where deleted_at is null order by saved_at desc`),
      sql`select * from collections where deleted_at is null`,
      sql`select * from highlights where deleted_at is null`,
    ]);
    return json({ now: new Date(now).toISOString(), items: items.map(toItem), collections: collections.map(toCollection), highlights: highlights.map(toHighlight), orders });
  }
  const since = new Date(sinceMs - 5000).toISOString();
  const [items, collections, highlights] = await Promise.all([
    sql.query(`select ${META} from items where updated_at > $1::timestamptz`, [since]),
    sql`select * from collections where updated_at > ${since}::timestamptz`,
    sql`select * from highlights where updated_at > ${since}::timestamptz`,
  ]);
  return json({ now: new Date(now).toISOString(), items: items.map(toItem), collections: collections.map(toCollection), highlights: highlights.map(toHighlight), orders });
});
