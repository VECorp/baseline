import "server-only"

import { eq } from "drizzle-orm"

import { OFFICIAL_HOST } from "@/lib/baseline"
import { db, type Executor } from "@/lib/db"
import { appSettings, hosts } from "@/lib/db/schema"
import { ensureGame } from "./game"

/**
 * What every Baseline database needs: the settings row, the game (League of
 * Legends) and Baseline's official host. It only adds what's missing, so seeds and
 * test resets call it freely.
 */
export async function ensureBaseline(tx: Executor = db) {
  await tx.insert(appSettings).values({ id: 1 }).onConflictDoNothing()
  return { gameId: await ensureGame(tx), officialHostId: await officialHostId(tx) }
}

/** Baseline's official host, created the first time it's needed. */
export async function officialHostId(tx: Executor = db): Promise<string> {
  const find = () => tx.select({ id: hosts.id }).from(hosts).where(eq(hosts.official, true)).limit(1)
  const [existing] = await find()
  if (existing) return existing.id
  await tx
    .insert(hosts)
    .values({ ...OFFICIAL_HOST, official: true, verified: true })
    .onConflictDoNothing()
  const [created] = await find()
  if (!created) throw new Error(`Couldn't create the official host: the handle "${OFFICIAL_HOST.handle}" is taken`)
  return created.id
}
