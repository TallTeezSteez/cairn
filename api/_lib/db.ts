// The database (Neon Postgres). DATABASE_URL comes from the Neon storage hooked up in Vercel.
// Dev and tests swap in a local one with useDb() (see server/pglite.ts).
import { neon } from '@neondatabase/serverless';

export interface Sql {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<any[]>;
  query(text: string, params?: unknown[]): Promise<any[]>;
}

/** Builds the tagged-template form on top of a plain query(text, params). */
export function makeSql(query: (text: string, params: unknown[]) => Promise<any[]>): Sql {
  const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) text += `$${i + 1}${strings[i + 1]}`;
    return query(text, values);
  }) as Sql;
  sql.query = (text, params = []) => query(text, params);
  return sql;
}

let client: Sql | null = null;
let setUp: Promise<void> | null = null;

/** Dev and tests: use this database instead of Neon. */
export function useDb(sql: Sql | null): void { client = sql; setUp = null; }

export const hasDb = (): boolean => !!client || !!process.env.DATABASE_URL;

export function db(): Sql {
  if (client) return client;
  const url = process.env.DATABASE_URL;
  if (!url) throw Object.assign(new Error('Cairn has no database yet (DATABASE_URL is missing in Vercel).'), { status: 500 });
  const n = neon(url);
  client = makeSql((text, params) => n.query(text, params as any[]) as Promise<any[]>);
  return client;
}

const SCHEMA = 1;

const TABLES = [
  `create table if not exists settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now())`,
  `create table if not exists hits (k text not null, at timestamptz not null default now())`,
  `create index if not exists hits_k on hits (k, at)`,
  `create table if not exists collections (
     id uuid primary key, parent_id uuid, name text not null, color text not null default '', sort int not null default 0,
     updated_at timestamptz not null default now(), deleted_at timestamptz)`,
  `create index if not exists collections_updated on collections (updated_at)`,
  `create table if not exists items (
     id uuid primary key, url text not null, url_key text not null default '', title text not null default '',
     site text not null default '', author text not null default '', published text not null default '',
     saved_at timestamptz not null default now(), status text not null default 'inbox', kind text not null default 'bookmark',
     favorite boolean not null default false, collection_id uuid, tags text[] not null default '{}',
     cover text not null default '', excerpt text not null default '', words int not null default 0, progress real not null default 0,
     content text not null default '', note text not null default '', remind_on date,
     link_state text, link_checked_at timestamptz, link_fails int not null default 0, source text not null default '',
     updated_at timestamptz not null default now(), deleted_at timestamptz, search tsvector)`,
  `create unique index if not exists items_url_key on items (url_key) where deleted_at is null and url_key <> ''`,
  `create index if not exists items_updated on items (updated_at)`,
  `create index if not exists items_search on items using gin (search)`,
  `create table if not exists highlights (
     id uuid primary key, item_id uuid, quote text not null, note text not null default '', color text not null default 'yellow',
     prefix text not null default '', suffix text not null default '', source text not null default '',
     review jsonb, due date, created_at timestamptz not null default now(),
     updated_at timestamptz not null default now(), deleted_at timestamptz)`,
  `create index if not exists highlights_item on highlights (item_id)`,
  `create index if not exists highlights_updated on highlights (updated_at)`,
  `create table if not exists devices (
     id uuid primary key, name text not null, key_hash text not null, created_at timestamptz not null default now(),
     last_used_at timestamptz, revoked_at timestamptz)`,
];

/** Makes the tables the first time (and after an update that adds some). One quick check on every other start. */
export function ready(): Promise<void> {
  setUp ??= (async () => {
    const sql = db();
    try {
      const rows = await sql`select value from settings where key = 'schema'`;
      if (Number(rows[0]?.value) >= SCHEMA) return;
    } catch { /* no settings table yet: first start */ }
    for (const t of TABLES) await sql.query(t);
    await sql`insert into settings (key, value) values ('schema', ${JSON.stringify(SCHEMA)}::jsonb)
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  })().catch((e) => { setUp = null; throw e; });
  return setUp;
}

export async function getSetting<T = unknown>(key: string): Promise<T | undefined> {
  const rows = await db()`select value from settings where key = ${key}`;
  return rows[0]?.value as T | undefined;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db()`insert into settings (key, value) values (${key}, ${JSON.stringify(value)}::jsonb)
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}
