import { sql } from "drizzle-orm"
import { migrate } from "drizzle-orm/node-postgres/migrator"

import { db } from "@/lib/db"
import { ensureBaseline } from "@/server/services/baseline"

let migrated = false

/** Brings the test database to the latest schema, empties every table and adds the baseline. */
export async function resetDatabase() {
  if (!migrated) {
    await migrate(db, { migrationsFolder: "drizzle" })
    migrated = true
  }
  const { rows } = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`
  )
  if (rows.length) {
    await db.execute(sql.raw(`truncate ${rows.map((r) => `"${r.tablename}"`).join(", ")} restart identity cascade`))
  }
  await ensureBaseline()
}
