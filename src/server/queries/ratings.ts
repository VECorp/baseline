import "server-only"

import { and, desc, eq, inArray } from "drizzle-orm"
import { io } from "next/cache"
import { cache } from "react"

import { isProvisional, reliability } from "@/engine"
import { db } from "@/lib/db"
import { playerProfiles, playerRatings } from "@/lib/db/schema"
import type { CardTheme } from "@/lib/players/profile-input"
import { tierFor, type Tier } from "@/lib/rating/tiers"
import { startingRatings } from "@/server/services/ratings"
import { getGameId } from "./game"
import { isPublicPlayer } from "./public-players"

export type PlayerRating = {
  /** 1.00-16.00. */
  rating: number
  /** Doubt, in rating points. */
  deviation: number
  /** How sure the rating is, 0-100. */
  reliability: number
  /** Still resting on too few results to trust. */
  provisional: boolean
  matches: number
  wins: number
  losses: number
  tier: Tier
}

function shape(r: { rating: number; deviation: number; matches: number; wins: number; losses: number }): PlayerRating {
  return {
    ...r,
    reliability: reliability(r.deviation),
    provisional: isProvisional(r.deviation),
    tier: tierFor(r.rating),
  }
}

/**
 * Players' Baseline Ratings: from their results once they've played a rated
 * match, else where their profile starts them. Players without a profile are
 * left out.
 */
export async function getPlayerRatings(userIds: string[]): Promise<Map<string, PlayerRating>> {
  await io()
  const ids = [...new Set(userIds)]
  if (!ids.length) return new Map()
  const gameId = await getGameId()
  const rows = await db
    .select()
    .from(playerRatings)
    .where(and(eq(playerRatings.gameId, gameId), inArray(playerRatings.userId, ids)))
  const result = new Map(
    rows.map((r) => [
      r.userId,
      shape({ rating: r.rating, deviation: r.deviation, matches: r.ratedMatches, wins: r.wins, losses: r.losses }),
    ])
  )
  const unrated = ids.filter((id) => !result.has(id))
  for (const [userId, start] of await startingRatings(db, gameId, unrated, new Date())) {
    result.set(userId, shape({ ...start, matches: 0, wins: 0, losses: 0 }))
  }
  return result
}

export const getPlayerRating = cache(async (userId: string): Promise<PlayerRating | null> => {
  return (await getPlayerRatings([userId])).get(userId) ?? null
})

export type RatingBoardRow = PlayerRating & {
  userId: string
  handle: string
  fullName: string
  photoUrl: string | null
  cardTheme: CardTheme
  rank: number
}

/** Everyone with a rating from results, highest first; the same rating shares a rank. */
export async function getRatingBoard(limit = 100): Promise<RatingBoardRow[]> {
  await io()
  const gameId = await getGameId()
  const rows = await db
    .select({
      userId: playerProfiles.userId,
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
      cardTheme: playerProfiles.cardTheme,
      rating: playerRatings.rating,
      deviation: playerRatings.deviation,
      matches: playerRatings.ratedMatches,
      wins: playerRatings.wins,
      losses: playerRatings.losses,
    })
    .from(playerRatings)
    .innerJoin(playerProfiles, eq(playerProfiles.userId, playerRatings.userId))
    .where(and(eq(playerRatings.gameId, gameId), isPublicPlayer()))
    .orderBy(desc(playerRatings.rating), playerProfiles.fullName)
    .limit(limit)
  let rank = 0
  let previous: string | null = null
  return rows.map((row, index) => {
    // Shown to two decimals, so that's what ties on.
    const shown = row.rating.toFixed(2)
    if (shown !== previous) rank = index + 1
    previous = shown
    return { ...row, ...shape(row), rank }
  })
}
