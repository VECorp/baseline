import "server-only"

import { and, asc, count, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { entryMembers, matchParticipants, payouts, placements, playerProfiles, playerGames } from "@/lib/db/schema"
import type { PlayerCardData } from "@/lib/players/card"
import { buildCardData } from "./cards"
import { COUNTED_RESULTS, getCardExtrasForUsers } from "./player-stats"
import { getGameProfiles } from "./profile"
import { containsPattern } from "./search"
import { isPublicPlayer } from "./public-players"

export const DIRECTORY_SORTS = ["wins", "win_rate", "titles", "winnings", "newest"] as const
export type DirectorySort = (typeof DIRECTORY_SORTS)[number]

/** Fewest counted matches to be ranked by win % (so one lucky win isn't 100%). */
export const MIN_MATCHES_FOR_WIN_RATE = 5

export type DirectoryFilters = {
  q?: string
  /** Rank (skill level) id. */
  rank?: string
  /** Main role, e.g. "Jungle". */
  role?: string
  sort: DirectorySort
  page: number
  /** Players per page (the directory's own page size unless set). */
  pageSize?: number
}

export type DirectoryPlayer = { handle: string; card: PlayerCardData }

export const DIRECTORY_PAGE_SIZE = 24

/** Public players for the directory: filtered, sorted and paged in SQL, then built into cards. */
export async function listDirectoryPlayers(
  filters: DirectoryFilters
): Promise<{ players: DirectoryPlayer[]; total: number }> {
  await io()
  const record = db
    .select({
      userId: matchParticipants.userId,
      wins: sql<number>`count(*) filter (where ${matchParticipants.won})`.mapWith(Number).as("wins"),
      played: count().as("played"),
    })
    .from(matchParticipants)
    .where(inArray(matchParticipants.resultType, [...COUNTED_RESULTS]))
    .groupBy(matchParticipants.userId)
    .as("record")
  const titles = db
    .select({ userId: entryMembers.userId, titles: count().as("titles") })
    .from(placements)
    .innerJoin(entryMembers, eq(entryMembers.entryId, placements.entryId))
    .where(and(eq(placements.placeFrom, 1), eq(placements.placeTo, 1)))
    .groupBy(entryMembers.userId)
    .as("titles")
  const memberCounts = db
    .select({ entryId: entryMembers.entryId, members: count().as("members") })
    .from(entryMembers)
    .groupBy(entryMembers.entryId)
    .as("member_counts")
  // Team prizes are split evenly between teammates.
  const winnings = db
    .select({
      userId: entryMembers.userId,
      cents: sql<number>`sum(${payouts.amountCents}::numeric / ${memberCounts.members})`.as("cents"),
    })
    .from(payouts)
    .innerJoin(entryMembers, eq(entryMembers.entryId, payouts.entryId))
    .innerJoin(memberCounts, eq(memberCounts.entryId, payouts.entryId))
    .where(ne(payouts.status, "void"))
    .groupBy(entryMembers.userId)
    .as("winnings")

  const conditions: (SQL | undefined)[] = [isPublicPlayer()]
  const q = filters.q?.trim()
  if (q) {
    const pattern = containsPattern(q)
    conditions.push(
      or(
        ilike(playerProfiles.fullName, pattern),
        ilike(playerProfiles.handle, pattern),
        ilike(playerProfiles.nickname, pattern)
      )
    )
  }
  if (filters.rank || filters.role) {
    const plays = db
      .select({ userId: playerGames.userId })
      .from(playerGames)
      .where(
        and(
          filters.rank ? eq(playerGames.skillLevelId, filters.rank) : undefined,
          filters.role ? eq(playerGames.position, filters.role) : undefined
        )
      )
    conditions.push(inArray(playerProfiles.userId, plays))
  }
  const where = and(...conditions)

  const wins = sql`coalesce(${record.wins}, 0)`
  const order: SQL[] = {
    wins: [desc(wins), desc(sql`coalesce(${titles.titles}, 0)`)],
    win_rate: [
      desc(sql`coalesce(${record.played}, 0) >= ${MIN_MATCHES_FOR_WIN_RATE}`),
      sql`${record.wins}::numeric / nullif(${record.played}, 0) desc nulls last`,
      desc(wins),
    ],
    titles: [desc(sql`coalesce(${titles.titles}, 0)`), desc(wins)],
    winnings: [desc(sql`coalesce(${winnings.cents}, 0)`), desc(wins)],
    newest: [desc(playerProfiles.completedAt)],
  }[filters.sort]

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({ profile: playerProfiles })
      .from(playerProfiles)
      .leftJoin(record, eq(record.userId, playerProfiles.userId))
      .leftJoin(titles, eq(titles.userId, playerProfiles.userId))
      .leftJoin(winnings, eq(winnings.userId, playerProfiles.userId))
      .where(where)
      .orderBy(...order, asc(playerProfiles.fullName))
      .limit(filters.pageSize ?? DIRECTORY_PAGE_SIZE)
      .offset((filters.page - 1) * (filters.pageSize ?? DIRECTORY_PAGE_SIZE)),
    db.select({ total: count() }).from(playerProfiles).where(where),
  ])
  if (!rows.length) return { players: [], total }

  const userIds = rows.map((r) => r.profile.userId)
  const [games, extras] = await Promise.all([getGameProfiles(userIds), getCardExtrasForUsers(userIds)])
  const asOf = new Date()
  return {
    total,
    players: rows.map(({ profile }) => ({
      handle: profile.handle,
      card: buildCardData({ ...profile, game: games.get(profile.userId) ?? null }, asOf, extras.get(profile.userId)),
    })),
  }
}
