import "server-only"

import { attachDatabasePool } from "@vercel/functions"
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import { env } from "@/lib/env"
import * as schema from "./schema"
import { withVerifiedSsl } from "./url"

export type Database = NodePgDatabase<typeof schema>
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]
/** Either the root client or a transaction, for helpers that work inside both. */
export type Executor = Database | Transaction

function createPool() {
  const pool = new Pool({ connectionString: withVerifiedSsl(env.DATABASE_URL), max: 10, idleTimeoutMillis: 10_000 })
  // On Vercel Fluid compute, release idle clients before the instance suspends.
  attachDatabasePool(pool)
  return pool
}

// Reuse one pool across hot reloads in development.
const globalForDb = globalThis as unknown as { baselinePool?: Pool }
const pool = globalForDb.baselinePool ?? createPool()
if (process.env.NODE_ENV !== "production") globalForDb.baselinePool = pool

export const db: Database = drizzle({ client: pool, schema, casing: "snake_case" })
/** The underlying connection pool (scripts call pool.end() when done). */
export { pool, schema }
