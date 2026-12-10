import "server-only"

import { and, count, eq, gt, ne } from "drizzle-orm"
import { io } from "next/cache"
import { cache } from "react"

import { db } from "@/lib/db"
import { divisions, entries, entryMembers, placements, playerProfiles, tournaments } from "@/lib/db/schema"
import type { CardTheme } from "@/lib/players/profile-input"
import { rankingPoints, rankingTotal, rankingWindowStart, weekBefore } from "@/lib/rankings"
import { isPublicPlayer } from "./public-players"

type Player = {
  userId: string
  handle: string
  fullName: string
  photoUrl: string | null
  cardTheme: CardTheme
}

/** One player's finish in one finished bracket, with what it's worth. */
type Finish = Player & { formatId: string; completedAt: Date; points: number }

/** Which ranking: every format added up, or one format (like 1v1). */
export type RankingScope = { formatId?: string | null }

export type RankingRow = Player & {
  /** Ties share a rank. */
  rank: number
  /** Their rank a week ago, or null if they weren't ranked then. */
  previousRank: number | null
  points: number
  /** Finishes in the last 52 weeks (only the best ones count toward points). */
  events: number
}

export type PlayerRank = { rank: number; points: number }

/**
 * The request's clock, and the finishes from brackets completed in the 52 weeks
 * before it plus one more week (so rankings can show moves). Loaded once per
 * request. Disqualified entries get nothing; each member of a team gets the
 * team's points, as in doubles rankings.
 */
const recentFinishes = cache(async (): Promise<{ now: Date; finishes: Finish[] }> => {
  const now = new Date()
  const since = rankingWindowStart(weekBefore(now))
  const finished = and(eq(divisions.status, "completed"), gt(divisions.completedAt, since))
  // A bracket's size is how many entries it placed.
  const drawSizes = db
    .select({ divisionId: placements.divisionId, entries: count().as("entries") })
    .from(placements)
    .innerJoin(divisions, eq(divisions.id, placements.divisionId))
    .where(finished)
    .groupBy(placements.divisionId)
    .as("draw_sizes")
  const rows = await db
    .select({
      userId: playerProfiles.userId,
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
      cardTheme: playerProfiles.cardTheme,
      formatId: tournaments.formatId,
      completedAt: divisions.completedAt,
      placeFrom: placements.placeFrom,
      entries: drawSizes.entries,
    })
    .from(placements)
    .innerJoin(divisions, eq(divisions.id, placements.divisionId))
    .innerJoin(drawSizes, eq(drawSizes.divisionId, placements.divisionId))
    .innerJoin(tournaments, eq(tournaments.id, placements.tournamentId))
    .innerJoin(entries, eq(entries.id, placements.entryId))
    .innerJoin(entryMembers, eq(entryMembers.entryId, placements.entryId))
    .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
    .where(and(finished, ne(entries.status, "disqualified"), isPublicPlayer()))
  const finishes = rows.flatMap(({ placeFrom, entries: drawSize, completedAt, ...row }) => {
    const points = rankingPoints(placeFrom, Number(drawSize))
    return completedAt && points ? [{ ...row, completedAt, points }] : []
  })
  return { now, finishes }
})

/** The ranking as it stood at `asOf`, best first. */
function rankAt(finishes: Finish[], scope: RankingScope, asOf: Date) {
  const since = rankingWindowStart(asOf)
  const players = new Map<string, { player: Player; points: number[] }>()
  for (const f of finishes) {
    if (f.completedAt <= since || f.completedAt > asOf) continue
    if (scope.formatId && f.formatId !== scope.formatId) continue
    const entry = players.get(f.userId) ?? { player: f, points: [] }
    entry.points.push(f.points)
    players.set(f.userId, entry)
  }
  const rows = [...players.values()]
    .map(({ player, points }) => ({
      userId: player.userId,
      handle: player.handle,
      fullName: player.fullName,
      photoUrl: player.photoUrl,
      cardTheme: player.cardTheme,
      points: rankingTotal(points),
      events: points.length,
    }))
    // Ties go to whoever needed fewer events, then alphabetically.
    .sort((a, b) => b.points - a.points || a.events - b.events || a.fullName.localeCompare(b.fullName))
  return rows.map((row) => ({ ...row, rank: rows.findIndex((r) => r.points === row.points) + 1 }))
}

/** A ranking with each player's move since last week. */
export async function getRankings(scope: RankingScope = {}, limit = 100): Promise<RankingRow[]> {
  await io()
  const { now, finishes } = await recentFinishes()
  const lastWeek = new Map(rankAt(finishes, scope, weekBefore(now)).map((r) => [r.userId, r.rank]))
  return rankAt(finishes, scope, now)
    .slice(0, limit)
    .map((row) => ({ ...row, previousRank: lastWeek.get(row.userId) ?? null }))
}

/** Where each of these players is ranked overall (all formats), if they have points. */
export async function getPlayerRanks(userIds: string[]): Promise<Map<string, PlayerRank>> {
  await io()
  const { now, finishes } = await recentFinishes()
  const wanted = new Set(userIds)
  return new Map(
    rankAt(finishes, {}, now)
      .filter((row) => wanted.has(row.userId))
      .map((row) => [row.userId, { rank: row.rank, points: row.points }])
  )
}
