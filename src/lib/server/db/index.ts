/**
 * Drizzle over node-postgres. Works the same against Neon (use the pooled
 * connection string) and a local Postgres. On Vercel the pool is registered with
 * `attachDatabasePool` so idle clients are closed before a function suspends.
 */
import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __docfitDb?: { pool: Pool; db: Db } };

function create() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: url, max: 10, idleTimeoutMillis: 10_000 });
  attachDatabasePool(pool);
  return { pool, db: drizzle(pool, { schema }) };
}

/** The shared database handle (created on first use, so builds don't need DATABASE_URL). */
export function getDb(): Db {
  if (!globalForDb.__docfitDb) globalForDb.__docfitDb = create();
  return globalForDb.__docfitDb.db;
}

export { schema };
