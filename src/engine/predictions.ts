/**
 * Match predictions with free points, settled as a shared pool (pari-mutuel):
 * everyone's points on a match go into one pool, and the people who picked
 * the winner split it in proportion to what they put in. The house adds
 * nothing, so it can never pay out more than came in.
 *
 * Payouts are capped at MAX_MULTIPLIER times the stake, so a lopsided pool
 * can't pay a long shot 50x; what the cap holds back is not paid to anyone.
 */

/** Everyone starts with this many points. */
export const STARTING_POINTS = 1000
/** Points added every week after someone joins. */
export const WEEKLY_POINTS = 200
/** The most points one person can put on one match, in total. */
export const MAX_STAKE_PER_MATCH = 500
export const MIN_STAKE = 10
/** A winning pick pays at most this many times its stake. */
export const MAX_MULTIPLIER = 5

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** Predictions launched on this day; nobody earns weekly points for the weeks before it. */
export const PREDICTIONS_START = new Date("2026-12-14T00:00:00Z")

export type Pick = {
  id: string
  userId: string
  entryId: string
  opponentEntryId: string
  stake: number
}

/** What settlement needs to know about a match. */
export type MatchForSettlement = {
  /** The tournament was canceled. */
  canceled: boolean
  status: "pending" | "ready" | "completed" | "bye" | "void"
  resultType: "played" | "walkover" | "forfeit" | "dq" | null
  winnerEntryId: string | null
  /** The two entries the result was recorded for. */
  participants: string[] | null
  entryAId: string | null
  entryBId: string | null
}

export type PickOutcome = { status: "pending"; payout: null } | { status: "won" | "lost" | "refunded"; payout: number }

const sameMatchup = (pick: Pick, a: string | null | undefined, b: string | null | undefined) =>
  Boolean(a && b) &&
  ((pick.entryId === a && pick.opponentEntryId === b) || (pick.entryId === b && pick.opponentEntryId === a))

/**
 * Settles every pick on one match. Picks are refunded when the match won't
 * be played (canceled, void, bye, walkover), when the players in it changed
 * since the pick, or when nobody picked the winner.
 */
export function settleMatch(match: MatchForSettlement, picks: Pick[]): Map<string, PickOutcome> {
  const out = new Map<string, PickOutcome>()
  const refund = (p: Pick) => out.set(p.id, { status: "refunded", payout: p.stake })

  if (match.canceled || match.status === "void" || match.status === "bye" || match.resultType === "walkover") {
    picks.forEach(refund)
    return out
  }

  const [p0, p1] = match.participants ?? []
  if (match.winnerEntryId && p0 && p1) {
    const valid = picks.filter((p) => sameMatchup(p, p0, p1))
    picks.filter((p) => !valid.includes(p)).forEach(refund)
    const total = sum(valid)
    const winners = sum(valid.filter((p) => p.entryId === match.winnerEntryId))
    if (!winners) {
      valid.forEach(refund)
      return out
    }
    for (const p of valid) {
      out.set(
        p.id,
        p.entryId === match.winnerEntryId
          ? { status: "won", payout: payoutFor(p.stake, winners, total) }
          : { status: "lost", payout: 0 }
      )
    }
    return out
  }

  // Not decided yet. A pick for players who are no longer in the match is refunded.
  for (const p of picks) {
    if (match.entryAId && match.entryBId && !sameMatchup(p, match.entryAId, match.entryBId)) refund(p)
    else out.set(p.id, { status: "pending", payout: null })
  }
  return out
}

/** What a winning stake pays from a pool: its share of the whole pool, capped, rounded down. */
export function payoutFor(stake: number, winningSide: number, total: number): number {
  if (winningSide <= 0) return stake
  return Math.floor(Math.min((stake * total) / winningSide, stake * MAX_MULTIPLIER))
}

/** How many times their stake someone would get back if `stake` more went on a side, as things stand. */
export function multiplierIfAdded(stake: number, side: number, total: number): number {
  if (stake <= 0) return side > 0 ? Math.min(total / side, MAX_MULTIPLIER) : 1
  return payoutFor(stake, side + stake, total + stake) / stake
}

/** The chance the crowd gives each side, 0-100 (50/50 before anyone picks). */
export function crowdChance(sideA: number, sideB: number): [number, number] {
  const total = sideA + sideB
  if (!total) return [50, 50]
  const a = Math.round((sideA / total) * 100)
  return [a, 100 - a]
}

/** Free points given to someone so far: the starting points plus one top-up per full week. */
export function pointsGranted(joinedAt: Date, now: Date): number {
  const from = Math.max(joinedAt.getTime(), PREDICTIONS_START.getTime())
  const weeks = Math.max(0, Math.floor((now.getTime() - from) / WEEK_MS))
  return STARTING_POINTS + weeks * WEEKLY_POINTS
}

const sum = (picks: Pick[]) => picks.reduce((n, p) => n + p.stake, 0)
