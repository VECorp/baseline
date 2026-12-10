import "server-only"

import { and, asc, eq, isNotNull, lt, or, isNull, sql } from "drizzle-orm"

import { db } from "@/lib/db"
import { games, playerGames, riotProfiles, skillLevels, type RiotChampion } from "@/lib/db/schema"
import { riotEnabled } from "@/lib/env"
import { GAME } from "@/lib/game/league-of-legends"
import { splitRiotId } from "@/lib/players/riot-id"
import { rankForTier } from "@/lib/riot/ranks"
import {
  championData,
  findAccount,
  findPlatform,
  findSoloRank,
  findTopMastery,
  RiotUnavailable,
} from "@/server/riot/client"

/** How many of a player's champions to show. */
const TOP_CHAMPIONS = 3
/** Viewing a profile refreshes it from Riot when it's older than this. */
export const STALE_AFTER_MS = 6 * 3_600_000

export type RiotIdCheck =
  | { kind: "found"; riotId: string }
  | { kind: "missing" }
  /** Riot couldn't say (it's down, rate limited, or not set up): take the player's word for now. */
  | { kind: "unknown" }

/** Whether a Riot ID belongs to an account, with Riot's spelling of it. */
export async function checkRiotId(riotId: string): Promise<RiotIdCheck> {
  const parts = splitRiotId(riotId)
  if (!riotEnabled || !parts) return { kind: "unknown" }
  try {
    const account = await findAccount(parts)
    return account ? { kind: "found", riotId: `${account.gameName}#${account.tagLine}` } : { kind: "missing" }
  } catch (error) {
    if (error instanceof RiotUnavailable) return { kind: "unknown" }
    throw error
  }
}

/**
 * Fetches a player's account, server, Solo/Duo rank and top champions from Riot and
 * saves them. Their Solo/Duo rank becomes their Baseline rank (unless an admin set it).
 * Throws RiotUnavailable when Riot can't answer; their last details stay as they were.
 */
export async function syncRiotProfile(userId: string, now = new Date()) {
  if (!riotEnabled) return "off" as const
  const [player] = await db
    .select({ riotId: playerGames.riotId, gameId: playerGames.gameId, skillSetByAdmin: playerGames.skillSetByAdmin })
    .from(playerGames)
    .innerJoin(games, eq(games.id, playerGames.gameId))
    .where(and(eq(playerGames.userId, userId), eq(games.slug, GAME.slug)))
    .limit(1)
  const parts = player?.riotId ? splitRiotId(player.riotId) : null
  if (!player?.riotId || !parts) {
    await db.delete(riotProfiles).where(eq(riotProfiles.userId, userId))
    return "no_riot_id" as const
  }
  const riotId = player.riotId

  // The account and server only change with the Riot ID, so they're looked up again only then.
  const [known] = await db.select().from(riotProfiles).where(eq(riotProfiles.userId, userId)).limit(1)
  let puuid = known?.riotId === riotId ? known.puuid : null
  let platform = known?.riotId === riotId ? known.platform : null
  if (!puuid) {
    const account = await findAccount(parts)
    if (!account) {
      await saveRiotProfile(userId, { riotId, syncedAt: now })
      return "not_found" as const
    }
    puuid = account.puuid
  }
  platform ??= await findPlatform(puuid)

  const [solo, mastery, champs] = await Promise.all([
    findSoloRank(platform, puuid),
    findTopMastery(platform, puuid, TOP_CHAMPIONS),
    championData(),
  ])
  const topChampions: RiotChampion[] = mastery.flatMap((m) => {
    const champ = champs.byId.get(m.championId)
    return champ ? [{ id: m.championId, ...champ, points: m.championPoints, level: m.championLevel }] : []
  })
  await saveRiotProfile(userId, {
    riotId,
    puuid,
    platform,
    soloTier: solo?.tier ?? null,
    soloDivision: solo?.rank ?? null,
    soloLp: solo?.leaguePoints ?? null,
    soloWins: solo?.wins ?? null,
    soloLosses: solo?.losses ?? null,
    topChampions,
    ddragonVersion: champs.version,
    syncedAt: now,
  })

  // Their real rank seeds them, not the one they picked (an admin's correction still wins).
  if (solo && !player.skillSetByAdmin) {
    const ranks = await db
      .select({ id: skillLevels.id, label: skillLevels.label })
      .from(skillLevels)
      .where(eq(skillLevels.gameId, player.gameId))
    const rank = rankForTier(solo.tier, ranks)
    if (rank) {
      await db
        .update(playerGames)
        .set({ skillLevelId: rank.id })
        .where(and(eq(playerGames.userId, userId), eq(playerGames.gameId, player.gameId)))
    }
  }
  return "synced" as const
}

type RiotProfileRow = typeof riotProfiles.$inferInsert

async function saveRiotProfile(userId: string, values: Omit<RiotProfileRow, "userId">) {
  const row = {
    puuid: null,
    platform: null,
    soloTier: null,
    soloDivision: null,
    soloLp: null,
    soloWins: null,
    soloLosses: null,
    topChampions: [],
    ddragonVersion: null,
    ...values,
  }
  await db
    .insert(riotProfiles)
    .values({ userId, ...row })
    .onConflictDoUpdate({ target: riotProfiles.userId, set: row })
}

/** For page views: refreshes a player from Riot if it's been a while. Never throws. */
export async function refreshRiotProfileIfStale(userId: string, now = new Date()) {
  if (!riotEnabled) return
  try {
    const [known] = await db
      .select({ syncedAt: riotProfiles.syncedAt, riotId: riotProfiles.riotId, current: playerGames.riotId })
      .from(playerGames)
      .leftJoin(riotProfiles, eq(riotProfiles.userId, playerGames.userId))
      .where(eq(playerGames.userId, userId))
      .limit(1)
    if (!known?.current) return
    const fresh =
      known.riotId === known.current && known.syncedAt && now.getTime() - known.syncedAt.getTime() < STALE_AFTER_MS
    if (!fresh) await syncRiotProfile(userId, now)
  } catch (error) {
    console.error("[riot] Couldn't refresh", userId, error instanceof Error ? error.message : error)
  }
}

/**
 * The daily refresh: players never fetched, or fetched longest ago, a few at a time so Riot's
 * rate limits hold. Stops early if Riot says to slow down. Returns how many were refreshed.
 */
export async function syncStaleRiotProfiles(now = new Date(), limit = 25) {
  if (!riotEnabled) return 0
  const cutoff = new Date(now.getTime() - STALE_AFTER_MS)
  const due = await db
    .select({ userId: playerGames.userId })
    .from(playerGames)
    .leftJoin(riotProfiles, eq(riotProfiles.userId, playerGames.userId))
    .where(
      and(
        isNotNull(playerGames.riotId),
        or(
          isNull(riotProfiles.userId),
          lt(riotProfiles.syncedAt, cutoff),
          sql`${riotProfiles.riotId} <> ${playerGames.riotId}`
        )
      )
    )
    .orderBy(sql`${riotProfiles.syncedAt} asc nulls first`, asc(playerGames.userId))
    .limit(limit)
  let synced = 0
  for (const { userId } of due) {
    try {
      await syncRiotProfile(userId, now)
      synced++
    } catch (error) {
      if (error instanceof RiotUnavailable) {
        console.error("[riot] Stopping the refresh:", error.message)
        break
      }
      console.error("[riot] Couldn't refresh", userId, error)
    }
  }
  return synced
}
