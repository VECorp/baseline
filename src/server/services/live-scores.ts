import "server-only"

import { and, eq, inArray } from "drizzle-orm"

import type { MatchKey } from "@/engine"
import { SCORING_FORMATS, replayScore, type Side } from "@/engine/tennis-score"
import { db } from "@/lib/db"
import { divisions, entryMembers, liveScores, matches, tournaments } from "@/lib/db/schema"
import { authorizeTournament } from "@/server/authz"
import { ActionError } from "@/server/errors"
import type { SessionUser } from "@/server/session"
import { saveMatchResult } from "./results"

/** Why someone may keep a match's score: they run the tournament, they're its umpire, or they play in it and it has none. */
export type ScorerRole = "staff" | "umpire" | "player"

export const SCORE_MOVED_ON = "The score changed on another phone. It's been updated, so check it and try again."

/**
 * Who may score a match, besides tournament staff (checked by the caller):
 * its umpire, or, when it has no umpire, the players in it.
 */
export async function scorerRoleFor(userId: string, matchId: string): Promise<"umpire" | "player" | null> {
  const [match] = await db
    .select({ umpireId: matches.umpireId, a: matches.entryAId, b: matches.entryBId })
    .from(matches)
    .where(eq(matches.id, matchId))
  if (!match) return null
  if (match.umpireId) return match.umpireId === userId ? "umpire" : null
  const sides = [match.a, match.b].filter((id): id is string => Boolean(id))
  if (!sides.length) return null
  const [member] = await db
    .select({ entryId: entryMembers.entryId })
    .from(entryMembers)
    .where(and(eq(entryMembers.userId, userId), inArray(entryMembers.entryId, sides)))
    .limit(1)
  return member ? "player" : null
}

/** The match row, locked, with what scoring needs. */
async function lockMatch(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], matchId: string) {
  const [match] = await tx
    .select({
      id: matches.id,
      key: matches.key,
      status: matches.status,
      entryAId: matches.entryAId,
      entryBId: matches.entryBId,
      resultType: matches.resultType,
      divisionId: matches.divisionId,
      tournamentId: divisions.tournamentId,
      scoring: tournaments.scoring,
      tournamentStatus: tournaments.status,
    })
    .from(matches)
    .innerJoin(divisions, eq(divisions.id, matches.divisionId))
    .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))
    .where(eq(matches.id, matchId))
    .for("update", { of: matches })
  if (!match) throw new ActionError("That match doesn't exist anymore.")
  return match
}

/**
 * Starts keeping a match's score, with who serves first. A score started for
 * other players (the bracket changed since) is replaced.
 */
export async function startLiveScore(params: { matchId: string; firstServer: Side; actorId: string; now: Date }) {
  const { matchId, firstServer, actorId, now } = params
  return db.transaction(async (tx) => {
    const match = await lockMatch(tx, matchId)
    if (match.tournamentStatus === "canceled") throw new ActionError("This tournament was canceled.")
    if (match.resultType) throw new ActionError("This match already has a result.")
    if (match.status !== "ready" || !match.entryAId || !match.entryBId)
      throw new ActionError("This match can be scored once both players are known.")
    const [existing] = await tx.select().from(liveScores).where(eq(liveScores.matchId, matchId))
    if (existing && existing.entryAId === match.entryAId && existing.entryBId === match.entryBId) {
      // Nothing played yet: they can still change who serves first.
      if (existing.points.length) throw new ActionError("This match is already being scored.")
      await tx
        .update(liveScores)
        .set({ firstServer, version: existing.version + 1, updatedAt: now })
        .where(eq(liveScores.matchId, matchId))
      return
    }
    if (existing) await tx.delete(liveScores).where(eq(liveScores.matchId, matchId))
    await tx.insert(liveScores).values({
      matchId,
      tournamentId: match.tournamentId,
      entryAId: match.entryAId,
      entryBId: match.entryBId,
      format: SCORING_FORMATS[match.scoring].format,
      firstServer,
      startedBy: actorId,
      startedAt: now,
      updatedAt: now,
    })
  })
}

/**
 * Adds a point (or takes the last one back). `pointsPlayed` is how many points
 * the scorer's screen showed, so two phones scoring at once can't both count
 * the same rally. Winning the last point records the result.
 */
export async function changeLiveScore(params: {
  matchId: string
  change: { point: Side } | { undo: true }
  pointsPlayed: number
  actorId: string
  now: Date
}) {
  const { matchId, change, pointsPlayed, actorId, now } = params
  const finished = await db.transaction(async (tx) => {
    const match = await lockMatch(tx, matchId)
    const [live] = await tx.select().from(liveScores).where(eq(liveScores.matchId, matchId))
    if (!live || live.entryAId !== match.entryAId || live.entryBId !== match.entryBId)
      throw new ActionError("Start scoring this match first.")
    if (live.finishedAt || match.resultType)
      throw new ActionError("This match is over. The organizers can correct the result from the bracket.")
    if (live.points.length !== pointsPlayed) throw new ActionError(SCORE_MOVED_ON)
    let points: Side[]
    if ("undo" in change) {
      if (!live.points.length) throw new ActionError("There's no point to take back.")
      points = live.points.slice(0, -1)
    } else {
      if (replayScore(live.format, live.firstServer, live.points).winner) throw new ActionError("This match is over.")
      points = [...live.points, change.point]
    }
    await tx
      .update(liveScores)
      .set({ points, version: live.version + 1, updatedAt: now })
      .where(eq(liveScores.matchId, matchId))
    return replayScore(live.format, live.firstServer, points).winner !== null
  })
  if (finished) await recordLiveResult(matchId, actorId, now)
}

/**
 * Records the result of a finished live score in the bracket (the winner
 * advances), with the sets won. Safe to call again.
 */
export async function recordLiveResult(matchId: string, actorId: string, now: Date) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const [row] = await db
      .select({
        live: liveScores,
        key: matches.key,
        entryAId: matches.entryAId,
        entryBId: matches.entryBId,
        resultType: matches.resultType,
        divisionId: divisions.id,
        revision: divisions.revision,
        tournamentId: divisions.tournamentId,
      })
      .from(liveScores)
      .innerJoin(matches, eq(matches.id, liveScores.matchId))
      .innerJoin(divisions, eq(divisions.id, matches.divisionId))
      .where(eq(liveScores.matchId, matchId))
    if (!row || row.live.finishedAt) return
    const score = replayScore(row.live.format, row.live.firstServer, row.live.points)
    if (!score.winner) return
    if (!row.resultType) {
      if (row.entryAId !== row.live.entryAId || row.entryBId !== row.live.entryBId) return
      try {
        await saveMatchResult({
          tournamentId: row.tournamentId,
          divisionId: row.divisionId,
          matchKey: row.key as MatchKey,
          input: {
            winner: score.winner === "a" ? row.live.entryAId : row.live.entryBId,
            type: "played",
            score: { mode: "series", a: score.setsWon.a, b: score.setsWon.b },
          },
          expectedRevision: row.revision,
          confirmInvalidate: [],
          actorId,
          now,
        })
      } catch (error) {
        // Another change to the bracket landed first: read it again and retry.
        if (error instanceof ActionError && attempt < 2) continue
        throw error
      }
    }
    await db.update(liveScores).set({ finishedAt: now }).where(eq(liveScores.matchId, matchId))
    return
  }
}

/** Why `user` may keep a match's score, or null: tournament staff, the match's umpire, or (with no umpire) its players. */
export async function scorerRole(user: SessionUser, matchId: string): Promise<ScorerRole | null> {
  try {
    await authorizeTournament(user, { matchId }, "score")
    return "staff"
  } catch (error) {
    if (!(error instanceof ActionError)) throw error
  }
  return scorerRoleFor(user.id, matchId)
}

/** Assigns (or removes) a match's umpire. */
export async function setMatchUmpire(matchId: string, umpireId: string | null) {
  await db.update(matches).set({ umpireId }).where(eq(matches.id, matchId))
}
