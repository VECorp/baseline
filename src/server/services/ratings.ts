import "server-only"

import { and, asc, count, eq, inArray } from "drizzle-orm"

import { countsForRating, profileScore, replayRatings, type RatedMatch, type StartingRating } from "@/engine"
import type { Executor } from "@/lib/db"
import { games, matchParticipants, playerGames, playerProfiles, playerRatings, skillLevels } from "@/lib/db/schema"
import { toEngineMatchmaking } from "@/lib/game/matchmaking"

/**
 * Where each player's Baseline Rating starts: their profile score (NTRP level
 * and years playing, weighted as admins set in Admin > Game).
 */
export async function startingRatings(
  tx: Executor,
  gameId: string,
  userIds: string[],
  now: Date
): Promise<Map<string, StartingRating>> {
  if (!userIds.length) return new Map()
  const [game] = await tx.select({ matchmaking: games.matchmaking }).from(games).where(eq(games.id, gameId)).limit(1)
  if (!game) return new Map()
  const profiles = await tx
    .select({
      userId: playerProfiles.userId,
      birthDate: playerProfiles.birthDate,
      debutYear: playerGames.debutYear,
      skillRank: skillLevels.rank,
    })
    .from(playerProfiles)
    .leftJoin(playerGames, and(eq(playerGames.userId, playerProfiles.userId), eq(playerGames.gameId, gameId)))
    .leftJoin(skillLevels, eq(skillLevels.id, playerGames.skillLevelId))
    .where(inArray(playerProfiles.userId, userIds))
  const [{ levels }] = await tx.select({ levels: count() }).from(skillLevels).where(eq(skillLevels.gameId, gameId))
  const config = toEngineMatchmaking(game.matchmaking)
  return new Map(
    profiles.map((p) => {
      const score = profileScore(
        {
          userId: p.userId,
          skillRank: p.skillRank,
          skillLevels: Math.max(levels, 1),
          debutYear: p.debutYear,
          birthDate: p.birthDate,
        },
        config,
        now
      )
      return [p.userId, { rating: score.rating, deviation: score.deviation }]
    })
  )
}

/**
 * Replays every rated match in the game to rebuild the Baseline Rating from
 * scratch, each player starting from their profile. Fast at community scale.
 */
export async function replayGameRatings(tx: Executor, gameId: string, now: Date) {
  const rows = await tx
    .select({
      matchId: matchParticipants.matchId,
      userId: matchParticipants.userId,
      won: matchParticipants.won,
      resultType: matchParticipants.resultType,
      completedAt: matchParticipants.completedAt,
    })
    .from(matchParticipants)
    .where(eq(matchParticipants.gameId, gameId))
    .orderBy(asc(matchParticipants.completedAt), asc(matchParticipants.matchId))

  const byMatch = new Map<string, typeof rows>()
  for (const r of rows) byMatch.set(r.matchId, [...(byMatch.get(r.matchId) ?? []), r])
  const history: RatedMatch[] = []
  for (const [matchId, list] of byMatch) {
    const type = list[0]!.resultType
    if (!countsForRating(type)) continue
    const winners = list.filter((r) => r.won)
    const losers = list.filter((r) => !r.won)
    if (!winners.length || !losers.length) continue
    history.push({
      matchId,
      completedAt: list[0]!.completedAt.toISOString(),
      sideA: winners.map((r) => r.userId),
      sideB: losers.map((r) => r.userId),
      winner: "A",
      type,
    })
  }

  await tx.delete(playerRatings).where(eq(playerRatings.gameId, gameId))
  const userIds = [...new Set(history.flatMap((m) => [...m.sideA, ...m.sideB]))]
  if (!userIds.length) return
  const replayed = replayRatings(history, await startingRatings(tx, gameId, userIds, now), now)
  const values = [...replayed.entries()].map(([userId, state]) => ({
    userId,
    gameId,
    rating: state.rating,
    deviation: state.deviation,
    volatility: state.volatility,
    ratedMatches: state.matches,
    wins: state.wins,
    losses: state.losses,
    lastPlayedAt: state.lastPlayedAt ? new Date(state.lastPlayedAt) : null,
    updatedAt: now,
  }))
  if (values.length) await tx.insert(playerRatings).values(values)
}

/** Rebuilds ratings for every game (after a migration, or from the seed script). */
export async function replayAllRatings(tx: Executor, now: Date) {
  for (const { id } of await tx.select({ id: games.id }).from(games)) await replayGameRatings(tx, id, now)
}

/** One player's Baseline Rating now: from results, else where their profile starts them (null without a profile). */
export async function ratingFor(tx: Executor, gameId: string, userId: string, now: Date): Promise<number | null> {
  const [row] = await tx
    .select({ rating: playerRatings.rating })
    .from(playerRatings)
    .where(and(eq(playerRatings.gameId, gameId), eq(playerRatings.userId, userId)))
    .limit(1)
  if (row) return row.rating
  return (await startingRatings(tx, gameId, [userId], now)).get(userId)?.rating ?? null
}
