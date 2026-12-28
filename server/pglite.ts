// A local Postgres (PGlite) standing in for Neon. Dev server and tests only; never part of the deployed site.
import { PGlite } from '@electric-sql/pglite';
import { makeSql, type Sql } from '../api/_lib/db.js';

export async function localDb(dataDir?: string): Promise<{ sql: Sql; close: () => Promise<void> }> {
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;
  const sql = makeSql(async (text, params) => (await pg.query(text, params as any[])).rows as any[]);
  return { sql, close: () => pg.close() };
}
