import "server-only"

import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, notExists, sql } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import {
  divisions,
  entries,
  entryMembers,
  liveScores,
  matches,
  playerProfiles,
  predictions,
  tournaments,
  user,
} from "@/lib/db/schema"
import type { LeaderRow, MarketView, MyPickView, PointsView } from "@/lib/predictions/view"
import { hasConfirmedEmail } from "@/server/confirm-email"
import { matchColumns, viewsFor } from "@/server/queries/live-scores"
import { isPredictionMember, loadMarkets, pointsFor, settle } from "@/server/services/predictions"

/**
 * Matches taking predictions: both players known, not started, not decided,
 * in a published bracket. Soonest first.
 */
export async function getOpenMarkets(viewer: { id: string; emailVerified: boolean } | null): Promise<MarketView[]> {
  const viewerId = viewer?.id ?? null
  await io()
  const rows = await db
    .select(matchColumns)
    .from(matches)
    .innerJoin(divisions, eq(divisions.id, matches.divisionId))
    .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))
    .where(
      and(
        eq(matches.status, "ready"),
        isNull(matches.resultType),
        isNotNull(matches.entryAId),
        isNotNull(matches.entryBId),
        ne(divisions.status, "draft"),
        inArray(tournaments.status, ["published", "in_progress"]),
        notExists(
          db
            .select({ one: sql`1` })
            .from(liveScores)
            .where(
              and(
                eq(liveScores.matchId, matches.id),
                eq(liveScores.entryAId, matches.entryAId),
                eq(liveScores.entryBId, matches.entryBId),
                sql`jsonb_array_length(${liveScores.points}) > 0`
              )
            )
        )
      )
    )
    .orderBy(
      sql`${matches.scheduledAt} asc nulls last`,
      asc(tournaments.startsAt),
      asc(matches.round),
      asc(matches.position)
    )
    .limit(60)
  if (!rows.length) return []
  const ids = rows.map((r) => r.id)
  const [views, picks, playing] = await Promise.all([
    viewsFor(rows),
    db.select().from(predictions).where(inArray(predictions.matchId, ids)),
    viewerId
      ? db.select({ entryId: entryMembers.entryId }).from(entryMembers).where(eq(entryMembers.userId, viewerId))
      : [],
  ])
  const myEntries = new Set(playing.map((p) => p.entryId))
  const member = viewer ? await isPredictionMember(db, viewer.id) : false

  return views.map((match) => {
    const [a, b] = [match.sides[0]?.entryId, match.sides[1]?.entryId]
    const current = picks.filter(
      (p) =>
        p.matchId === match.id &&
        ((p.entryId === a && p.opponentEntryId === b) || (p.entryId === b && p.opponentEntryId === a))
    )
    const pool = (entryId: string | undefined, who?: string) =>
      current.filter((p) => p.entryId === entryId && (!who || p.userId === who)).reduce((n, p) => n + p.stake, 0)
    const inIt = (a && myEntries.has(a)) || (b && myEntries.has(b))
    return {
      match,
      pools: [pool(a), pool(b)],
      pickers: new Set(current.map((p) => p.userId)).size,
      mine: viewerId ? [pool(a, viewerId), pool(b, viewerId)] : [0, 0],
      blocked: !viewer
        ? "Sign in to predict."
        : !member
          ? "Predictions are for members."
          : inIt
            ? "You're playing in this match."
            : !hasConfirmedEmail(viewer)
              ? "Confirm your email to predict."
              : null,
    }
  })
}

/** Someone's points, and their picks newest first. */
export async function getMyPredictions(userId: string): Promise<{ points: PointsView; picks: MyPickView[] }> {
  await io()
  const { balance, inPlay, net, picks } = await pointsFor(db, userId)
  const recent = [...picks].sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime()).slice(0, 100)
  const matchIds = [...new Set(recent.map((p) => p.matchId))]
  const entryIds = [...new Set(recent.map((p) => p.entryId))]
  const [rows, names] = await Promise.all([
    matchIds.length
      ? db
          .select(matchColumns)
          .from(matches)
          .innerJoin(divisions, eq(divisions.id, matches.divisionId))
          .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))
          .where(inArray(matches.id, matchIds))
      : [],
    entryIds.length
      ? db.select({ id: entries.id, name: entries.name }).from(entries).where(inArray(entries.id, entryIds))
      : [],
  ])
  const views = new Map((await viewsFor(rows)).map((v) => [v.id, v]))
  return {
    points: { balance, inPlay, net, member: await isPredictionMember(db, userId) },
    picks: recent.flatMap((p) => {
      const match = views.get(p.matchId)
      if (!match) return []
      const side = match.sides[0]?.entryId === p.entryId ? 0 : match.sides[1]?.entryId === p.entryId ? 1 : null
      return [
        {
          id: p.id,
          match,
          side,
          pickedName: names.find((n) => n.id === p.entryId)?.name ?? "A player who left",
          stake: p.stake,
          status: p.outcome.status,
          payout: p.outcome.payout,
          createdAt: p.createdAt.toISOString(),
        },
      ]
    }),
  }
}

/** Just the points, for the header of the Predict page. */
export async function getMyPoints(userId: string): Promise<PointsView> {
  await io()
  const [{ balance, inPlay, net }, member] = [await pointsFor(db, userId), await isPredictionMember(db, userId)]
  return { balance, inPlay, net, member }
}

/** The season's best predictors: points won minus points lost on decided picks made this year. */
export async function getPredictionLeaders(year: number, limit = 50): Promise<LeaderRow[]> {
  await io()
  const from = new Date(Date.UTC(year, 0, 1))
  const to = new Date(Date.UTC(year + 1, 0, 1))
  const picks = await db
    .select()
    .from(predictions)
    .where(and(gte(predictions.createdAt, from), lt(predictions.createdAt, to)))
  if (!picks.length) return []
  const markets = await loadMarkets(db, [...new Set(picks.map((p) => p.matchId))])
  const settled = settle(picks, markets)

  const byUser = new Map<string, { picks: number; won: number; net: number }>()
  for (const p of settled) {
    if (p.outcome.status !== "won" && p.outcome.status !== "lost") continue
    const row = byUser.get(p.userId) ?? { picks: 0, won: 0, net: 0 }
    row.picks += 1
    if (p.outcome.status === "won") row.won += 1
    row.net += p.outcome.payout - p.stake
    byUser.set(p.userId, row)
  }
  const ranked = [...byUser.entries()]
    .sort(([, x], [, y]) => y.net - x.net || y.won - x.won || x.picks - y.picks)
    .slice(0, limit)
  if (!ranked.length) return []
  const people = await db
    .select({
      id: user.id,
      name: user.name,
      fullName: playerProfiles.fullName,
      handle: playerProfiles.handle,
      photoUrl: playerProfiles.photoUrl,
    })
    .from(user)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, user.id))
    .where(
      inArray(
        user.id,
        ranked.map(([id]) => id)
      )
    )
    .orderBy(desc(user.createdAt))
  return ranked.map(([userId, stats]) => {
    const person = people.find((p) => p.id === userId)
    return {
      userId,
      name: person?.fullName ?? person?.name ?? "Someone",
      handle: person?.handle ?? null,
      photoUrl: person?.photoUrl ?? null,
      ...stats,
    }
  })
}
