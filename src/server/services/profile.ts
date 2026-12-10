import "server-only"

import { and, count, eq, isNull, ne, sql } from "drizzle-orm"

import type { Executor } from "@/lib/db"
import { playerProfiles, playerGames } from "@/lib/db/schema"
import { suggestHandle } from "@/lib/players/profile-input"

export async function isHandleTaken(tx: Executor, handle: string, exceptUserId?: string) {
  const rows = await tx
    .select({ userId: playerProfiles.userId })
    .from(playerProfiles)
    .where(
      and(
        sql`lower(${playerProfiles.handle}) = lower(${handle})`,
        exceptUserId ? ne(playerProfiles.userId, exceptUserId) : undefined
      )
    )
    .limit(1)
  return rows.length > 0
}

/** A free handle based on the player's name: "jordan-rivera", then "jordan-rivera-2"... */
export async function suggestAvailableHandle(tx: Executor, fullName: string) {
  const base = suggestHandle(fullName).padEnd(3, "0")
  for (let n = 1; n < 50; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`
    if (!(await isHandleTaken(tx, candidate))) return candidate
  }
  return `${base}-${Date.now().toString(36)}`
}

/** Marks the profile complete once it has basics and their League of Legends details (a photo is optional). */
export async function markProfileCompleteIfReady(tx: Executor, userId: string) {
  const [profile] = await tx
    .select({ userId: playerProfiles.userId })
    .from(playerProfiles)
    .where(and(eq(playerProfiles.userId, userId), isNull(playerProfiles.completedAt)))
    .limit(1)
  if (!profile) return false
  const [game] = await tx.select({ n: count() }).from(playerGames).where(eq(playerGames.userId, userId))
  if (!game.n) return false
  await tx.update(playerProfiles).set({ completedAt: new Date() }).where(eq(playerProfiles.userId, userId))
  return true
}
