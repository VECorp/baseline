import "server-only"

import { and, asc, desc, eq, gt, inArray, isNull, ne, or } from "drizzle-orm"
import { io } from "next/cache"

import { SCORING_FORMATS } from "@/engine/tennis-score"
import { db } from "@/lib/db"
import { divisions, entries, entryMembers, liveScores, matches, playerProfiles, tournaments } from "@/lib/db/schema"
import { buildScoreboard } from "@/lib/live/scoreboard"
import type { LiveMatchView, LiveSideView } from "@/lib/live/view"
import { loadBracketState } from "@/server/services/bracket-store"
import { matchLabels } from "@/server/services/match-labels"

/** A finished match stays on the live scoreboards this long, so viewers see the final score. */
const SHOW_FINISHED_MS = 20 * 60_000

export type MatchRow = {
  id: string
  key: string
  divisionId: string
  status: LiveMatchView["status"]
  entryAId: string | null
  entryBId: string | null
  court: string | null
  scheduledAt: Date | null
  umpireId: string | null
  tournamentId: string
  tournamentName: string
  tournamentSlug: string
  scoring: keyof typeof SCORING_FORMATS
}

export const matchColumns = {
  id: matches.id,
  key: matches.key,
  divisionId: matches.divisionId,
  status: matches.status,
  entryAId: matches.entryAId,
  entryBId: matches.entryBId,
  court: matches.court,
  scheduledAt: matches.scheduledAt,
  umpireId: matches.umpireId,
  tournamentId: tournaments.id,
  tournamentName: tournaments.name,
  tournamentSlug: tournaments.slug,
  scoring: tournaments.scoring,
}

/** Builds the views for a set of matches, with names, labels and live scores. */
export async function viewsFor(rows: MatchRow[]): Promise<LiveMatchView[]> {
  if (!rows.length) return []
  const matchIds = rows.map((r) => r.id)
  const entryIds = rows.flatMap((r) => [r.entryAId, r.entryBId]).filter((id): id is string => Boolean(id))
  const umpireIds = rows.map((r) => r.umpireId).filter((id): id is string => Boolean(id))
  const divisionIds = [...new Set(rows.map((r) => r.divisionId))]
  const [liveRows, entryRows, memberRows, umpireRows, labelMaps] = await Promise.all([
    db.select().from(liveScores).where(inArray(liveScores.matchId, matchIds)),
    entryIds.length
      ? db
          .select({ id: entries.id, name: entries.name, seed: entries.seed })
          .from(entries)
          .where(inArray(entries.id, entryIds))
      : [],
    entryIds.length
      ? db
          .select({
            entryId: entryMembers.entryId,
            userId: entryMembers.userId,
            fullName: playerProfiles.fullName,
            handle: playerProfiles.handle,
            photoUrl: playerProfiles.photoUrl,
          })
          .from(entryMembers)
          .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
          .where(inArray(entryMembers.entryId, entryIds))
      : [],
    umpireIds.length
      ? db
          .select({ userId: playerProfiles.userId, fullName: playerProfiles.fullName })
          .from(playerProfiles)
          .where(inArray(playerProfiles.userId, umpireIds))
      : [],
    Promise.all(divisionIds.map(async (id) => [id, matchLabels((await loadBracketState(db, id)).state)] as const)),
  ])
  const labels = new Map(labelMaps)

  const side = (entryId: string | null): LiveSideView | null => {
    const entry = entryRows.find((e) => e.id === entryId)
    if (!entry) return null
    return {
      entryId: entry.id,
      name: entry.name,
      seed: entry.seed,
      members: memberRows
        .filter((m) => m.entryId === entry.id)
        .map(({ userId, fullName, handle, photoUrl }) => ({ userId, fullName, handle, photoUrl })),
    }
  }

  return rows.map((r) => {
    const live = liveRows.find((l) => l.matchId === r.id)
    // A score kept for other players (the bracket changed since) doesn't count.
    const current = live && live.entryAId === r.entryAId && live.entryBId === r.entryBId ? live : null
    const format = SCORING_FORMATS[r.scoring]
    return {
      id: r.id,
      tournament: { id: r.tournamentId, name: r.tournamentName, slug: r.tournamentSlug },
      label: labels.get(r.divisionId)?.get(r.key as never) ?? r.key,
      status: r.status,
      court: r.court,
      scheduledAt: r.scheduledAt?.toISOString() ?? null,
      sides: [side(r.entryAId), side(r.entryBId)],
      formatLabel: current ? formatLabelOf(current.format) : format.label,
      umpire: umpireRows.find((u) => u.userId === r.umpireId)?.fullName ?? null,
      umpireId: r.umpireId,
      scoreboard: current ? buildScoreboard(current.format, current.firstServer, current.points) : null,
      score: current ? { format: current.format, firstServer: current.firstServer, points: current.points } : null,
      started: Boolean(current),
      finished: Boolean(current?.finishedAt),
      updatedAt: current?.updatedAt.toISOString() ?? null,
    }
  })
}

function formatLabelOf(format: (typeof SCORING_FORMATS)[keyof typeof SCORING_FORMATS]["format"]) {
  const match = Object.values(SCORING_FORMATS).find(
    (f) =>
      f.format.bestOf === format.bestOf &&
      f.format.noAd === format.noAd &&
      f.format.finalSetMatchTiebreak === format.finalSetMatchTiebreak
  )
  return match?.label ?? "Best of 3"
}

const baseQuery = () =>
  db
    .select(matchColumns)
    .from(matches)
    .innerJoin(divisions, eq(divisions.id, matches.divisionId))
    .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))

/** One match, for the scoring screen and its public scoreboard. */
export async function getLiveMatch(matchId: string): Promise<LiveMatchView | null> {
  await io()
  const rows = await baseQuery().where(and(eq(matches.id, matchId), ne(divisions.status, "draft")))
  const [view] = await viewsFor(rows)
  return view ?? null
}

/** Matches being scored live in a tournament (and ones that just finished). */
export async function getTournamentLiveMatches(tournamentId: string): Promise<LiveMatchView[]> {
  await io()
  const now = new Date()
  const rows = await db
    .select(matchColumns)
    .from(liveScores)
    .innerJoin(matches, eq(matches.id, liveScores.matchId))
    .innerJoin(divisions, eq(divisions.id, matches.divisionId))
    .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))
    .where(
      and(
        eq(liveScores.tournamentId, tournamentId),
        or(isNull(liveScores.finishedAt), gt(liveScores.finishedAt, new Date(now.getTime() - SHOW_FINISHED_MS)))
      )
    )
    .orderBy(desc(liveScores.startedAt))
  return (await viewsFor(rows)).filter((v) => v.started)
}

/** Every match being scored live anywhere (home page). */
export async function getAllLiveMatches(): Promise<LiveMatchView[]> {
  await io()
  const now = new Date()
  const rows = await db
    .select(matchColumns)
    .from(liveScores)
    .innerJoin(matches, eq(matches.id, liveScores.matchId))
    .innerJoin(divisions, eq(divisions.id, matches.divisionId))
    .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))
    .where(or(isNull(liveScores.finishedAt), gt(liveScores.finishedAt, new Date(now.getTime() - SHOW_FINISHED_MS))))
    .orderBy(desc(liveScores.startedAt))
    .limit(12)
  return (await viewsFor(rows)).filter((v) => v.started)
}

/**
 * Matches `userId` can score now: the ones they umpire, and their own matches
 * that have no umpire. Waiting to be played or being played.
 */
export async function getMyScoringMatches(userId: string): Promise<LiveMatchView[]> {
  await io()
  const mine = db.select({ id: entryMembers.entryId }).from(entryMembers).where(eq(entryMembers.userId, userId))
  const rows = await baseQuery()
    .where(
      and(
        eq(matches.status, "ready"),
        inArray(tournaments.status, ["published", "in_progress"]),
        or(
          eq(matches.umpireId, userId),
          and(isNull(matches.umpireId), or(inArray(matches.entryAId, mine), inArray(matches.entryBId, mine)))
        )
      )
    )
    .orderBy(asc(matches.scheduledAt), asc(matches.round), asc(matches.position))
    .limit(30)
  return viewsFor(rows)
}

/** Live scoreboards by match, for the bracket (only where the score is for the players now in the match). */
export async function getLiveScoreboards(tournamentId: string) {
  const rows = await db
    .select({ live: liveScores, entryAId: matches.entryAId, entryBId: matches.entryBId })
    .from(liveScores)
    .innerJoin(matches, eq(matches.id, liveScores.matchId))
    .where(eq(liveScores.tournamentId, tournamentId))
  return new Map(
    rows
      .filter((r) => r.live.entryAId === r.entryAId && r.live.entryBId === r.entryBId)
      .map((r) => [
        r.live.matchId,
        { ...buildScoreboard(r.live.format, r.live.firstServer, r.live.points), finished: Boolean(r.live.finishedAt) },
      ])
  )
}
