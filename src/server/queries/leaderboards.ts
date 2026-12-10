import "server-only"

import { and, count, desc, eq, gte, inArray, ne, sql, type SQL } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { divisions, entryMembers, matchParticipants, payouts, placements, playerProfiles } from "@/lib/db/schema"
import type { CardTheme } from "@/lib/players/profile-input"
import { localInputToUtc, utcToLocalInput } from "@/lib/time"
import { COUNTED_RESULTS } from "./player-stats"
import { isPublicPlayer } from "./public-players"

export const LEADERBOARD_METRICS = ["wins", "win_rate", "titles", "winnings"] as const
export type LeaderboardMetric = (typeof LEADERBOARD_METRICS)[number]
export const LEADERBOARD_PERIODS = ["all", "year", "month"] as const
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number]

/** Fewest counted matches to appear on the win % board (fewer for a single month). */
export function minMatchesForWinRate(period: LeaderboardPeriod) {
  return period === "month" ? 3 : 5
}

export type LeaderboardRow = {
  rank: number
  userId: string
  handle: string
  fullName: string
  photoUrl: string | null
  /** Their card's theme, for the podium's colors. */
  cardTheme: CardTheme
  /** The ranked number: wins, a 0-1 win rate, titles, or cents. */
  value: number
  wins: number
  losses: number
}

const LIMIT = 50

/** Start of this year or month in the community's time zone (null = all time). */
function periodStart(period: LeaderboardPeriod, timeZone: string, now: Date) {
  if (period === "all") return null
  const local = utcToLocalInput(now, timeZone)
  return localInputToUtc(
    period === "year" ? `${local.slice(0, 4)}-01-01T00:00` : `${local.slice(0, 7)}-01T00:00`,
    timeZone
  )
}

/** Competition ranking: ties share a rank (1, 2, 2, 4). */
function ranked<T extends { value: number }>(rows: T[]): (T & { rank: number })[] {
  // Rows are sorted best first, so the first row with the same value holds the shared rank.
  return rows.map((row) => ({ ...row, rank: rows.findIndex((r) => r.value === row.value) + 1 }))
}

export async function getLeaderboard({
  metric,
  period,
  timeZone,
}: {
  metric: LeaderboardMetric
  period: LeaderboardPeriod
  timeZone: string
}): Promise<LeaderboardRow[]> {
  await io()
  const since = periodStart(period, timeZone, new Date())
  const player = {
    userId: playerProfiles.userId,
    handle: playerProfiles.handle,
    fullName: playerProfiles.fullName,
    photoUrl: playerProfiles.photoUrl,
    cardTheme: playerProfiles.cardTheme,
  }
  const groupByPlayer = [
    playerProfiles.userId,
    playerProfiles.handle,
    playerProfiles.fullName,
    playerProfiles.photoUrl,
    playerProfiles.cardTheme,
  ]

  // Records (wins and win %) count matches played in the period.
  const recordFilter = and(
    inArray(matchParticipants.resultType, [...COUNTED_RESULTS]),
    since ? gte(matchParticipants.completedAt, since) : undefined,
    isPublicPlayer()
  )
  const records = await db
    .select({
      ...player,
      wins: sql<number>`count(*) filter (where ${matchParticipants.won})`.mapWith(Number),
      played: count(),
    })
    .from(matchParticipants)
    .innerJoin(playerProfiles, eq(playerProfiles.userId, matchParticipants.userId))
    .where(recordFilter)
    .groupBy(...groupByPlayer)
  const recordOf = (userId: string) => records.find((r) => r.userId === userId)
  const withRecord = <T extends { userId: string }>(row: T) => {
    const r = recordOf(row.userId)
    return { ...row, wins: r?.wins ?? 0, losses: r ? r.played - r.wins : 0 }
  }

  if (metric === "wins" || metric === "win_rate") {
    const rows = records
      .filter((r) => (metric === "wins" ? r.wins > 0 : r.played >= minMatchesForWinRate(period)))
      .map((r) => ({ ...r, losses: r.played - r.wins, value: metric === "wins" ? r.wins : r.wins / r.played }))
      .sort(
        (a, b) => b.value - a.value || b.wins - a.wins || a.losses - b.losses || a.fullName.localeCompare(b.fullName)
      )
      .slice(0, LIMIT)
    return ranked(rows).map(({ played: _played, ...r }) => r)
  }

  // Titles and winnings count brackets finished in the period.
  const finished: (SQL | undefined)[] = [
    eq(divisions.status, "completed"),
    since ? gte(divisions.completedAt, since) : undefined,
    isPublicPlayer(),
  ]
  if (metric === "titles") {
    const rows = await db
      .select({ ...player, value: count() })
      .from(placements)
      .innerJoin(divisions, eq(divisions.id, placements.divisionId))
      .innerJoin(entryMembers, eq(entryMembers.entryId, placements.entryId))
      .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
      .where(and(eq(placements.placeFrom, 1), eq(placements.placeTo, 1), ...finished))
      .groupBy(...groupByPlayer)
      .orderBy(desc(count()))
      .limit(LIMIT)
    return ranked(
      rows.map(withRecord).sort((a, b) => b.value - a.value || b.wins - a.wins || a.fullName.localeCompare(b.fullName))
    )
  }

  const memberCounts = db
    .select({ entryId: entryMembers.entryId, members: count().as("members") })
    .from(entryMembers)
    .groupBy(entryMembers.entryId)
    .as("member_counts")
  // Team prizes are split evenly between teammates.
  const cents = sql<number>`round(sum(${payouts.amountCents}::numeric / ${memberCounts.members}))`.mapWith(Number)
  const rows = await db
    .select({ ...player, value: cents })
    .from(payouts)
    .innerJoin(divisions, eq(divisions.id, payouts.divisionId))
    .innerJoin(entryMembers, eq(entryMembers.entryId, payouts.entryId))
    .innerJoin(memberCounts, eq(memberCounts.entryId, payouts.entryId))
    .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
    .where(and(ne(payouts.status, "void"), ...finished))
    .groupBy(...groupByPlayer)
    .orderBy(desc(cents))
    .limit(LIMIT)
  return ranked(
    rows.map(withRecord).sort((a, b) => b.value - a.value || b.wins - a.wins || a.fullName.localeCompare(b.fullName))
  )
}
