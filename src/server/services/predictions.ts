import "server-only"

import { and, eq, inArray, sql } from "drizzle-orm"

import {
  MAX_STAKE_PER_MATCH,
  MIN_STAKE,
  pointsGranted,
  settleMatch,
  type MatchForSettlement,
  type PickOutcome,
} from "@/engine/predictions"
import { db, type Executor } from "@/lib/db"
import { divisions, entryMembers, liveScores, matches, predictions, tournaments, user } from "@/lib/db/schema"
import { ActionError } from "@/server/errors"

export type PredictionRow = typeof predictions.$inferSelect

export type SettledPick = PredictionRow & { outcome: PickOutcome }

/** What a match's market needs: whether it's open, and how to settle it. */
export type MarketMatch = MatchForSettlement & {
  id: string
  divisionStatus: (typeof divisions.$inferSelect)["status"]
  tournamentStatus: (typeof tournaments.$inferSelect)["status"]
  /** A live score for the players in the match has at least one point. */
  underway: boolean
}

const marketColumns = {
  id: matches.id,
  status: matches.status,
  resultType: matches.resultType,
  winnerEntryId: matches.resultWinnerEntryId,
  participants: matches.resultParticipants,
  entryAId: matches.entryAId,
  entryBId: matches.entryBId,
  divisionStatus: divisions.status,
  tournamentStatus: tournaments.status,
  liveA: liveScores.entryAId,
  liveB: liveScores.entryBId,
  livePoints: sql<number>`coalesce(jsonb_array_length(${liveScores.points}), 0)`.mapWith(Number),
}

const selectMarkets = (tx: Executor, matchIds: string[]) =>
  tx
    .select(marketColumns)
    .from(matches)
    .innerJoin(divisions, eq(divisions.id, matches.divisionId))
    .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))
    .leftJoin(liveScores, eq(liveScores.matchId, matches.id))
    .where(inArray(matches.id, matchIds))

type MarketRow = Awaited<ReturnType<typeof selectMarkets>>[number]

function toMarket(r: MarketRow): MarketMatch {
  return {
    id: r.id,
    canceled: r.tournamentStatus === "canceled",
    status: r.status,
    resultType: r.resultType,
    winnerEntryId: r.winnerEntryId,
    participants: r.participants,
    entryAId: r.entryAId,
    entryBId: r.entryBId,
    divisionStatus: r.divisionStatus,
    tournamentStatus: r.tournamentStatus,
    underway: r.livePoints > 0 && r.liveA === r.entryAId && r.liveB === r.entryBId,
  }
}

/** The markets for some matches, by match id. */
export async function loadMarkets(tx: Executor, matchIds: string[], opts: { forUpdate?: boolean } = {}) {
  if (!matchIds.length) return new Map<string, MarketMatch>()
  const query = selectMarkets(tx, matchIds)
  const rows = opts.forUpdate ? await query.for("update", { of: matches }) : await query
  return new Map(rows.map((r) => [r.id, toMarket(r)]))
}

/**
 * Why a match isn't taking predictions, or null when it is. Predictions open
 * once both players are known and close at the first point (or the result).
 */
export function closedReason(m: MarketMatch): string | null {
  if (m.tournamentStatus === "canceled") return "This tournament was canceled."
  if (m.divisionStatus === "draft" || (m.tournamentStatus !== "published" && m.tournamentStatus !== "in_progress"))
    return "This match isn't taking predictions."
  if (m.resultType || m.status === "completed") return "This match is over."
  if (m.status !== "ready" || !m.entryAId || !m.entryBId) return "Predictions open once both players are known."
  if (m.underway) return "Predictions closed when the match started."
  return null
}

/** Settles picks against their matches (picks on matches that were deleted are gone, as if refunded). */
export function settle(picks: PredictionRow[], markets: Map<string, MarketMatch>): SettledPick[] {
  const byMatch = new Map<string, PredictionRow[]>()
  for (const p of picks) byMatch.set(p.matchId, [...(byMatch.get(p.matchId) ?? []), p])
  const out: SettledPick[] = []
  for (const [matchId, rows] of byMatch) {
    const market = markets.get(matchId)
    if (!market) continue
    const outcomes = settleMatch(market, rows)
    for (const p of rows) out.push({ ...p, outcome: outcomes.get(p.id)! })
  }
  return out
}

/** Every pick on these matches, settled. */
export async function settledPicksOn(tx: Executor, matchIds: string[]): Promise<SettledPick[]> {
  if (!matchIds.length) return []
  // Sequential: a transaction runs one query at a time.
  const rows = await tx.select().from(predictions).where(inArray(predictions.matchId, matchIds))
  const markets = await loadMarkets(tx, matchIds)
  return settle(rows, markets)
}

export type PointsSummary = {
  /** Points they can use now. */
  balance: number
  /** Points on matches that haven't been decided. */
  inPlay: number
  /** Points won minus points lost, over decided picks. */
  net: number
  picks: SettledPick[]
}

/** Someone's points: free points granted, minus what they put on matches, plus what came back. */
export async function pointsFor(tx: Executor, userId: string, now: Date): Promise<PointsSummary> {
  const [account] = await tx.select({ createdAt: user.createdAt }).from(user).where(eq(user.id, userId))
  const granted = account ? pointsGranted(account.createdAt, now) : 0
  const ids = (
    await tx.selectDistinct({ id: predictions.matchId }).from(predictions).where(eq(predictions.userId, userId))
  ).map((r) => r.id)
  const picks = (await settledPicksOn(tx, ids)).filter((p) => p.userId === userId)
  let balance = granted
  let inPlay = 0
  let net = 0
  for (const p of picks) {
    balance -= p.stake
    if (p.outcome.status === "pending") inPlay += p.stake
    else balance += p.outcome.payout
    if (p.outcome.status === "won" || p.outcome.status === "lost") net += p.outcome.payout - p.stake
  }
  return { balance, inPlay, net, picks }
}

/**
 * Puts points on one side of a match. Players in the match can't predict it.
 * Locks the person (so two taps can't spend the same points twice) and the
 * match (so it can't start or finish in between).
 */
export async function placePrediction(params: {
  userId: string
  matchId: string
  entryId: string
  stake: number
  now: Date
}) {
  const { userId, matchId, entryId, stake, now } = params
  if (!Number.isInteger(stake) || stake < MIN_STAKE) throw new ActionError(`Put at least ${MIN_STAKE} points on it.`)
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`predictions:${userId}`}, 0))`)
    const market = (await loadMarkets(tx, [matchId], { forUpdate: true })).get(matchId)
    if (!market) throw new ActionError("That match doesn't exist anymore.")
    const closed = closedReason(market)
    if (closed) throw new ActionError(closed)
    const { entryAId, entryBId } = market
    if (entryId !== entryAId && entryId !== entryBId)
      throw new ActionError("Those players aren't in this match anymore.")

    const [member] = await tx
      .select({ entryId: entryMembers.entryId })
      .from(entryMembers)
      .where(and(eq(entryMembers.userId, userId), inArray(entryMembers.entryId, [entryAId!, entryBId!])))
      .limit(1)
    if (member) throw new ActionError("You can't predict a match you're playing in.")

    const mine = await tx
      .select({ stake: predictions.stake, entryId: predictions.entryId, opponentEntryId: predictions.opponentEntryId })
      .from(predictions)
      .where(and(eq(predictions.matchId, matchId), eq(predictions.userId, userId)))
    const already = mine
      .filter((p) => [p.entryId, p.opponentEntryId].every((id) => id === entryAId || id === entryBId))
      .reduce((n, p) => n + p.stake, 0)
    if (already + stake > MAX_STAKE_PER_MATCH) {
      const left = MAX_STAKE_PER_MATCH - already
      throw new ActionError(
        left > 0
          ? `You can put ${left} more points on this match (${MAX_STAKE_PER_MATCH} at most per match).`
          : `You've put the most you can on this match (${MAX_STAKE_PER_MATCH} points).`
      )
    }

    const { balance } = await pointsFor(tx, userId, now)
    if (stake > balance) throw new ActionError(`You have ${balance} points to use.`)

    const [row] = await tx
      .insert(predictions)
      .values({
        matchId,
        userId,
        entryId,
        opponentEntryId: entryId === entryAId ? entryBId! : entryAId!,
        stake,
        createdAt: now,
      })
      .returning()
    return row
  })
}
