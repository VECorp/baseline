import "server-only"

import { and, asc, count, countDistinct, eq, inArray, lte, min, ne, sql } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { divisions, entries, entryMembers, matchParticipants, payouts, placements, tournaments } from "@/lib/db/schema"
import { BADGES, earnedBadges, longestWinStreak } from "@/lib/players/badges"
import { formAndStreak, type CardStats, type PlayerCardData } from "@/lib/players/card"

/** Result types that count toward records, streaks and ratings (not walkovers/forfeits). */
export const COUNTED_RESULTS = ["played", "dq"] as const

const LIVE_DIVISIONS = ["published", "in_progress", "completed"] as const

type CardExtras = Pick<PlayerCardData, "stats" | "badges" | "platformDebut">

/**
 * Card stats and badges for many players at once: a fixed number of grouped
 * queries however many players there are (the directory renders a page of cards).
 */
export async function getCardExtrasForUsers(userIds: string[]): Promise<Map<string, CardExtras>> {
  await io()
  const result = new Map<string, CardExtras>()
  if (!userIds.length) return result
  const memberCounts = db
    .select({ entryId: entryMembers.entryId, members: count().as("members") })
    .from(entryMembers)
    .groupBy(entryMembers.entryId)
    .as("member_counts")
  const [record, events, titles, podiums, winnings, history, giantSlayer] = await Promise.all([
    db
      .select({
        userId: matchParticipants.userId,
        wins: sql<number>`count(*) filter (where ${matchParticipants.won})`.mapWith(Number),
        losses: sql<number>`count(*) filter (where not ${matchParticipants.won})`.mapWith(Number),
      })
      .from(matchParticipants)
      .where(
        and(inArray(matchParticipants.userId, userIds), inArray(matchParticipants.resultType, [...COUNTED_RESULTS]))
      )
      .groupBy(matchParticipants.userId),
    db
      .select({
        userId: entryMembers.userId,
        tournaments: countDistinct(entryMembers.tournamentId),
        formats: countDistinct(tournaments.formatId),
        debut: min(tournaments.startsAt),
      })
      .from(entryMembers)
      .innerJoin(entries, eq(entries.id, entryMembers.entryId))
      .innerJoin(divisions, eq(divisions.id, entries.divisionId))
      .innerJoin(tournaments, eq(tournaments.id, entryMembers.tournamentId))
      .where(and(inArray(entryMembers.userId, userIds), inArray(divisions.status, [...LIVE_DIVISIONS])))
      .groupBy(entryMembers.userId),
    db
      .select({ userId: entryMembers.userId, n: count() })
      .from(placements)
      .innerJoin(entryMembers, eq(entryMembers.entryId, placements.entryId))
      .where(and(inArray(entryMembers.userId, userIds), eq(placements.placeFrom, 1)))
      .groupBy(entryMembers.userId),
    db
      .select({ userId: entryMembers.userId, n: count() })
      .from(placements)
      .innerJoin(entryMembers, eq(entryMembers.entryId, placements.entryId))
      .where(and(inArray(entryMembers.userId, userIds), lte(placements.placeFrom, 3)))
      .groupBy(entryMembers.userId),
    // Team prizes are split evenly between teammates for personal totals.
    db
      .select({
        userId: entryMembers.userId,
        cents: sql<number>`coalesce(sum(${payouts.amountCents}::numeric / ${memberCounts.members}), 0)`.mapWith((v) =>
          Math.round(Number(v))
        ),
      })
      .from(payouts)
      .innerJoin(entryMembers, eq(entryMembers.entryId, payouts.entryId))
      .innerJoin(memberCounts, eq(memberCounts.entryId, payouts.entryId))
      .where(and(inArray(entryMembers.userId, userIds), ne(payouts.status, "void")))
      .groupBy(entryMembers.userId),
    db
      .select({ userId: matchParticipants.userId, won: matchParticipants.won })
      .from(matchParticipants)
      .where(
        and(inArray(matchParticipants.userId, userIds), inArray(matchParticipants.resultType, [...COUNTED_RESULTS]))
      )
      .orderBy(asc(matchParticipants.userId), asc(matchParticipants.completedAt), asc(matchParticipants.matchId)),
    db
      .select({ userId: matchParticipants.userId, n: count() })
      .from(matchParticipants)
      .innerJoin(entries, eq(entries.id, matchParticipants.opponentEntryId))
      .where(
        and(
          inArray(matchParticipants.userId, userIds),
          eq(matchParticipants.won, true),
          eq(matchParticipants.resultType, "played"),
          eq(entries.seed, 1)
        )
      )
      .groupBy(matchParticipants.userId),
  ])

  const of = <T extends { userId: string }>(rows: T[], userId: string) => rows.find((r) => r.userId === userId)
  for (const userId of userIds) {
    const event = of(events, userId)
    // Oldest first.
    const results = history.filter((match) => match.userId === userId).map((match) => match.won)

    const stats: CardStats = {
      wins: of(record, userId)?.wins ?? 0,
      losses: of(record, userId)?.losses ?? 0,
      tournaments: event?.tournaments ?? 0,
      titles: of(titles, userId)?.n ?? 0,
      winningsCents: of(winnings, userId)?.cents ?? 0,
      ...formAndStreak(results),
    }

    const earned = earnedBadges({
      tournaments: stats.tournaments,
      formats: event?.formats ?? 0,
      wins: stats.wins,
      podiums: of(podiums, userId)?.n ?? 0,
      titles: stats.titles,
      longestWinStreak: longestWinStreak(results),
      winningsCents: stats.winningsCents,
      topSeedWins: of(giantSlayer, userId)?.n ?? 0,
    })

    result.set(userId, {
      stats,
      platformDebut: event?.debut ?? null,
      badges: earned.map((key) => ({
        key,
        label: BADGES[key].label,
        description: BADGES[key].description,
      })),
    })
  }
  return result
}

export async function getPlayerCardExtras(userId: string): Promise<CardExtras> {
  return (await getCardExtrasForUsers([userId])).get(userId)!
}
