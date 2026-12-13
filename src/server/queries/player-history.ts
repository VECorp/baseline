import "server-only"

import { and, asc, count, countDistinct, desc, eq, inArray, max, ne, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { io } from "next/cache"

import type { ResultType, Score } from "@/engine"
import { formatScore } from "@/lib/brackets/match-helpers"
import { db } from "@/lib/db"
import {
  divisions,
  entries,
  entryMembers,
  matches,
  matchParticipants,
  payouts,
  placements,
  playerProfiles,
  gameFormats,
  gameModes,
  tournaments,
} from "@/lib/db/schema"
import { COUNTED_RESULTS } from "./player-stats"
import { isPublicPlayer } from "./public-players"

const LIVE_DIVISIONS = ["published", "in_progress", "completed"] as const
const counted = (type: ResultType) => (COUNTED_RESULTS as readonly ResultType[]).includes(type)

export type GameStats = {
  wins: number
  losses: number
  tournaments: number
  titles: number
  bestFinish: { placeFrom: number; placeTo: number } | null
  /** The run at the end of their counted matches, e.g. 3 wins in a row. */
  streak: { won: boolean; length: number } | null
  /** Sets won and lost across their matches, when scores were entered. */
  gamesWon: number | null
  gamesLost: number | null
}

/** A player's Tennis numbers on Baseline, or null before their first tournament. */
export async function getGameStats(userId: string): Promise<GameStats | null> {
  await io()
  const [played, [entered], finishes] = await Promise.all([
    db
      .select({
        won: matchParticipants.won,
        resultType: matchParticipants.resultType,
        pointsFor: matchParticipants.pointsFor,
        pointsAgainst: matchParticipants.pointsAgainst,
      })
      .from(matchParticipants)
      .where(eq(matchParticipants.userId, userId))
      .orderBy(asc(matchParticipants.completedAt), asc(matchParticipants.matchId)),
    db
      .select({ n: countDistinct(entryMembers.tournamentId) })
      .from(entryMembers)
      .innerJoin(entries, eq(entries.id, entryMembers.entryId))
      .innerJoin(divisions, eq(divisions.id, entries.divisionId))
      .where(and(eq(entryMembers.userId, userId), inArray(divisions.status, [...LIVE_DIVISIONS]))),
    db
      .select({ placeFrom: placements.placeFrom, placeTo: placements.placeTo })
      .from(placements)
      .innerJoin(entryMembers, eq(entryMembers.entryId, placements.entryId))
      .where(eq(entryMembers.userId, userId))
      .orderBy(asc(placements.placeFrom)),
  ])
  if (!entered.n) return null
  const rows = played.filter((m) => counted(m.resultType))
  const wins = rows.filter((m) => m.won).length
  let streak: GameStats["streak"] = null
  for (const m of rows)
    streak = streak && streak.won === m.won ? { won: m.won, length: streak.length + 1 } : { won: m.won, length: 1 }
  const scored = rows.filter((m) => m.pointsFor !== null && m.pointsAgainst !== null)
  return {
    wins,
    losses: rows.length - wins,
    tournaments: entered.n,
    titles: finishes.filter((f) => f.placeFrom === 1 && f.placeTo === 1).length,
    bestFinish: finishes[0] ? { placeFrom: finishes[0].placeFrom, placeTo: finishes[0].placeTo } : null,
    streak,
    gamesWon: scored.length ? scored.reduce((sum, m) => sum + m.pointsFor!, 0) : null,
    gamesLost: scored.length ? scored.reduce((sum, m) => sum + m.pointsAgainst!, 0) : null,
  }
}

export type TournamentHistoryRow = {
  tournamentId: string
  slug: string
  name: string
  startsAt: Date
  /** How it was played, e.g. "Doubles · Clay". */
  format: string
  finish: { placeFrom: number; placeTo: number } | null
  /** False while their bracket is still being played. */
  final: boolean
  winningsCents: number
}

/** "Doubles · Clay", or just "Singles" for a tournament without a court surface. */
const formatLabel = (formatName: string, modeName: string | null) =>
  modeName ? `${formatName} · ${modeName}` : formatName

/** Every tournament a player competed in, newest first, with where they finished and what they won. */
export async function getTournamentHistory(userId: string): Promise<TournamentHistoryRow[]> {
  await io()
  const memberCounts = db
    .select({ entryId: entryMembers.entryId, members: count().as("members") })
    .from(entryMembers)
    .groupBy(entryMembers.entryId)
    .as("member_counts")
  const rows = await db
    .select({
      entryId: entries.id,
      tournamentId: tournaments.id,
      slug: tournaments.slug,
      name: tournaments.name,
      startsAt: tournaments.startsAt,
      formatName: gameFormats.name,
      modeName: gameModes.name,
      divisionStatus: divisions.status,
      placeFrom: placements.placeFrom,
      placeTo: placements.placeTo,
      members: memberCounts.members,
    })
    .from(entryMembers)
    .innerJoin(entries, eq(entries.id, entryMembers.entryId))
    .innerJoin(divisions, eq(divisions.id, entries.divisionId))
    .innerJoin(tournaments, eq(tournaments.id, entryMembers.tournamentId))
    .innerJoin(gameFormats, eq(gameFormats.id, tournaments.formatId))
    .leftJoin(gameModes, eq(gameModes.id, tournaments.modeId))
    .innerJoin(memberCounts, eq(memberCounts.entryId, entries.id))
    .leftJoin(placements, eq(placements.entryId, entries.id))
    .where(and(eq(entryMembers.userId, userId), inArray(divisions.status, [...LIVE_DIVISIONS])))
    .orderBy(desc(tournaments.startsAt))
  if (!rows.length) return []
  const prizes = await db
    .select({ entryId: payouts.entryId, cents: payouts.amountCents })
    .from(payouts)
    .where(
      and(
        inArray(
          payouts.entryId,
          rows.map((r) => r.entryId)
        ),
        ne(payouts.status, "void")
      )
    )
  return rows.map((r) => {
    const prize = prizes.find((p) => p.entryId === r.entryId)?.cents ?? 0
    return {
      tournamentId: r.tournamentId,
      slug: r.slug,
      name: r.name,
      startsAt: r.startsAt,
      format: formatLabel(r.formatName, r.modeName),
      finish: r.placeFrom !== null && r.placeTo !== null ? { placeFrom: r.placeFrom, placeTo: r.placeTo } : null,
      final: r.divisionStatus === "completed",
      // Team prizes are split evenly between teammates.
      winningsCents: Math.round(prize / Math.max(r.members, 1)),
    }
  })
}

export type PlayerRef = { userId: string; handle: string; fullName: string; photoUrl: string | null }

export type MatchHistoryRow = {
  matchId: string
  completedAt: Date
  tournamentName: string
  tournamentSlug: string
  /** How the tournament was played, e.g. "Doubles · Clay". */
  format: string
  /** The court surface, e.g. "Clay", when the tournament set one. */
  surface: string | null
  won: boolean
  resultType: ResultType
  /** Sets won from this player's side, e.g. "2-1". */
  score: string | null
  opponentName: string
  /** Set when the opponent is a single player (links to their profile). */
  opponent: PlayerRef | null
}

const opponentEntries = alias(entries, "opponent_entries")

async function opponentPlayers(entryIds: string[]): Promise<Map<string, PlayerRef>> {
  if (!entryIds.length) return new Map()
  const rows = await db
    .select({
      entryId: entryMembers.entryId,
      userId: playerProfiles.userId,
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
    })
    .from(entryMembers)
    .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
    .where(inArray(entryMembers.entryId, entryIds))
  // Only single-player entries map to one profile.
  const byEntry = new Map<string, PlayerRef[]>()
  for (const { entryId, ...player } of rows) byEntry.set(entryId, [...(byEntry.get(entryId) ?? []), player])
  return new Map(
    [...byEntry].filter(([, players]) => players.length === 1).map(([entryId, [player]]) => [entryId, player])
  )
}

function scoreFromSide(score: Score | null, participants: string[] | null, entryId: string) {
  if (!score) return null
  return formatScore(score, participants?.[0] === entryId ? 0 : 1)
}

/** A player's matches, newest first. */
export async function getMatchHistory(
  userId: string,
  limit?: number
): Promise<{ rows: MatchHistoryRow[]; total: number }> {
  await io()
  const where = eq(matchParticipants.userId, userId)
  const query = db
    .select({
      matchId: matchParticipants.matchId,
      entryId: matchParticipants.entryId,
      opponentEntryId: matchParticipants.opponentEntryId,
      completedAt: matchParticipants.completedAt,
      won: matchParticipants.won,
      resultType: matchParticipants.resultType,
      score: matches.score,
      participants: matches.resultParticipants,
      tournamentName: tournaments.name,
      tournamentSlug: tournaments.slug,
      formatName: gameFormats.name,
      modeName: gameModes.name,
      opponentName: opponentEntries.name,
    })
    .from(matchParticipants)
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .innerJoin(tournaments, eq(tournaments.id, matchParticipants.tournamentId))
    .innerJoin(gameFormats, eq(gameFormats.id, tournaments.formatId))
    .leftJoin(gameModes, eq(gameModes.id, tournaments.modeId))
    .innerJoin(opponentEntries, eq(opponentEntries.id, matchParticipants.opponentEntryId))
    .where(where)
    .orderBy(desc(matchParticipants.completedAt), desc(matchParticipants.matchId))
  const [rows, [{ total }]] = await Promise.all([
    limit ? query.limit(limit) : query,
    db.select({ total: count() }).from(matchParticipants).where(where),
  ])
  const opponents = await opponentPlayers([...new Set(rows.map((r) => r.opponentEntryId))])
  return {
    total,
    rows: rows.map((r) => ({
      matchId: r.matchId,
      completedAt: r.completedAt,
      tournamentName: r.tournamentName,
      tournamentSlug: r.tournamentSlug,
      format: formatLabel(r.formatName, r.modeName),
      surface: r.modeName,
      won: r.won,
      resultType: r.resultType,
      score: scoreFromSide(r.score, r.participants, r.entryId),
      opponentName: r.opponentName,
      opponent: opponents.get(r.opponentEntryId) ?? null,
    })),
  }
}

export type OpponentRecord = PlayerRef & { matches: number; wins: number; losses: number }

/**
 * Who a player has faced: most played opponents, and "rivals" (played at
 * least twice with wins on both sides, closest records first).
 */
export async function getOpponents(
  userId: string
): Promise<{ mostPlayed: OpponentRecord[]; rivals: OpponentRecord[] }> {
  await io()
  const rows = await db
    .select({
      userId: playerProfiles.userId,
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
      matches: countDistinct(matchParticipants.matchId),
      wins: sql<number>`count(distinct ${matchParticipants.matchId}) filter (where ${matchParticipants.won})`.mapWith(
        Number
      ),
      lastPlayed: sql<Date>`max(${matchParticipants.completedAt})`.mapWith((v) => new Date(v)),
    })
    .from(matchParticipants)
    .innerJoin(entryMembers, eq(entryMembers.entryId, matchParticipants.opponentEntryId))
    .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
    .where(and(eq(matchParticipants.userId, userId), inArray(matchParticipants.resultType, [...COUNTED_RESULTS])))
    .groupBy(playerProfiles.userId, playerProfiles.handle, playerProfiles.fullName, playerProfiles.photoUrl)
  const records = rows.map(({ lastPlayed, ...r }) => ({ ...r, losses: r.matches - r.wins, lastPlayed }))
  const mostPlayed = [...records]
    .sort((a, b) => b.matches - a.matches || b.lastPlayed.getTime() - a.lastPlayed.getTime())
    .slice(0, 5)
  const rivals = records
    .filter((r) => r.matches >= 2 && r.wins > 0 && r.losses > 0)
    .sort((a, b) => b.matches - a.matches || Math.abs(a.wins - a.losses) - Math.abs(b.wins - b.losses))
    .slice(0, 5)
  const strip = ({ lastPlayed: _l, ...r }: (typeof records)[number]): OpponentRecord => r
  return { mostPlayed: mostPlayed.map(strip), rivals: rivals.map(strip) }
}

export type TeammateRecord = PlayerRef & { tournaments: number; matches: number; wins: number }

const mates = alias(entryMembers, "mates")

/** Who a player has teamed up with most (team formats). */
export async function getTeammates(userId: string): Promise<TeammateRecord[]> {
  await io()
  const rows = await db
    .select({
      userId: playerProfiles.userId,
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
      tournaments: countDistinct(entryMembers.entryId),
      matches: countDistinct(matchParticipants.matchId),
      wins: sql<number>`count(distinct ${matchParticipants.matchId}) filter (where ${matchParticipants.won})`.mapWith(
        Number
      ),
    })
    .from(entryMembers)
    .innerJoin(mates, and(eq(mates.entryId, entryMembers.entryId), ne(mates.userId, entryMembers.userId)))
    .innerJoin(entries, eq(entries.id, entryMembers.entryId))
    .innerJoin(divisions, eq(divisions.id, entries.divisionId))
    .innerJoin(playerProfiles, eq(playerProfiles.userId, mates.userId))
    .leftJoin(
      matchParticipants,
      and(
        eq(matchParticipants.entryId, entryMembers.entryId),
        eq(matchParticipants.userId, entryMembers.userId),
        inArray(matchParticipants.resultType, [...COUNTED_RESULTS])
      )
    )
    .where(and(eq(entryMembers.userId, userId), inArray(divisions.status, [...LIVE_DIVISIONS])))
    .groupBy(playerProfiles.userId, playerProfiles.handle, playerProfiles.fullName, playerProfiles.photoUrl)
  return rows.sort((a, b) => b.tournaments - a.tournaments || b.wins - a.wins).slice(0, 5)
}

export type HeadToHead = {
  /** Counted results only (walkovers and forfeits don't count). */
  wins: number
  losses: number
  /** Every match between them, newest first, from the first player's side. */
  matches: MatchHistoryRow[]
}

/** Two players' record against each other, from `userId`'s side. */
export async function getHeadToHead(userId: string, otherId: string): Promise<HeadToHead> {
  await io()
  const rows = await db
    .select({
      matchId: matchParticipants.matchId,
      entryId: matchParticipants.entryId,
      opponentEntryId: matchParticipants.opponentEntryId,
      completedAt: matchParticipants.completedAt,
      won: matchParticipants.won,
      resultType: matchParticipants.resultType,
      score: matches.score,
      participants: matches.resultParticipants,
      tournamentName: tournaments.name,
      tournamentSlug: tournaments.slug,
      formatName: gameFormats.name,
      modeName: gameModes.name,
      opponentName: opponentEntries.name,
    })
    .from(matchParticipants)
    .innerJoin(
      entryMembers,
      and(eq(entryMembers.entryId, matchParticipants.opponentEntryId), eq(entryMembers.userId, otherId))
    )
    .innerJoin(matches, eq(matches.id, matchParticipants.matchId))
    .innerJoin(tournaments, eq(tournaments.id, matchParticipants.tournamentId))
    .innerJoin(gameFormats, eq(gameFormats.id, tournaments.formatId))
    .leftJoin(gameModes, eq(gameModes.id, tournaments.modeId))
    .innerJoin(opponentEntries, eq(opponentEntries.id, matchParticipants.opponentEntryId))
    .where(eq(matchParticipants.userId, userId))
    .orderBy(desc(matchParticipants.completedAt), desc(matchParticipants.matchId))
  const opponents = await opponentPlayers([...new Set(rows.map((r) => r.opponentEntryId))])
  const decided = rows.filter((r) => counted(r.resultType))
  return {
    wins: decided.filter((r) => r.won).length,
    losses: decided.filter((r) => !r.won).length,
    matches: rows.map((r) => ({
      matchId: r.matchId,
      completedAt: r.completedAt,
      tournamentName: r.tournamentName,
      tournamentSlug: r.tournamentSlug,
      format: formatLabel(r.formatName, r.modeName),
      surface: r.modeName,
      won: r.won,
      resultType: r.resultType,
      score: scoreFromSide(r.score, r.participants, r.entryId),
      opponentName: r.opponentName,
      opponent: opponents.get(r.opponentEntryId) ?? null,
    })),
  }
}

export type Rivalry = {
  players: [PlayerRef, PlayerRef]
  /** Every match between them, walkovers included. */
  matches: number
  /** Counted results from the first player's side. */
  wins: number
  losses: number
}

/** The matchups played most often between public players, busiest first (most recently played breaks ties). */
export async function listRivalries(limit = 6): Promise<Rivalry[]> {
  await io()
  const opponent = alias(entryMembers, "opponent_members")
  const decided = inArray(matchParticipants.resultType, [...COUNTED_RESULTS])
  const pairs = await db
    .select({
      a: matchParticipants.userId,
      b: opponent.userId,
      matches: count(),
      wins: sql<number>`count(*) filter (where ${matchParticipants.won} and ${decided})`.mapWith(Number),
      losses: sql<number>`count(*) filter (where not ${matchParticipants.won} and ${decided})`.mapWith(Number),
    })
    .from(matchParticipants)
    .innerJoin(opponent, eq(opponent.entryId, matchParticipants.opponentEntryId))
    // Each pair once, from the side with the smaller id.
    .where(sql`${matchParticipants.userId} < ${opponent.userId}`)
    .groupBy(matchParticipants.userId, opponent.userId)
    .orderBy(desc(count()), desc(max(matchParticipants.completedAt)))
    // Room for pairs dropped below because a player isn't public.
    .limit(limit * 4)
  if (!pairs.length) return []
  const profiles = await db
    .select({
      userId: playerProfiles.userId,
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
    })
    .from(playerProfiles)
    .where(and(inArray(playerProfiles.userId, [...new Set(pairs.flatMap((p) => [p.a, p.b]))]), isPublicPlayer()))
  const byId = new Map(profiles.map((p) => [p.userId, p]))
  return pairs
    .flatMap(({ a, b, ...record }) => {
      const [first, second] = [byId.get(a), byId.get(b)]
      return first && second ? [{ players: [first, second] as [PlayerRef, PlayerRef], ...record }] : []
    })
    .slice(0, limit)
}
