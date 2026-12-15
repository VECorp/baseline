/**
 * Match predictions with points admins give out, settled as a shared pool (pari-mutuel):
 * everyone's points on a match go into one pool, and the people who picked
 * the winner split it in proportion to what they put in. The house adds
 * nothing, so it can never pay out more than came in.
 *
 * Payouts are capped at MAX_MULTIPLIER times the stake, so a lopsided pool
 * can't pay a long shot 50x; what the cap holds back is not paid to anyone.
 */

/** What the admin form suggests giving someone they add. */
export const SUGGESTED_GRANT = 1000
/** The most points one person can put on one match, in total. */
export const MAX_STAKE_PER_MATCH = 500
export const MIN_STAKE = 10
/** A winning pick pays at most this many times its stake. */
export const MAX_MULTIPLIER = 5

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

/**
 * Someone's points: what admins gave them, minus what they put on matches,
 * plus what came back, minus rewards they traded for (canceled ones excepted).
 */
export function pointsBalance(params: {
  granted: number
  picks: { stake: number; outcome: PickOutcome }[]
  redeemed: number
}): { balance: number; inPlay: number; net: number } {
  let balance = params.granted - params.redeemed
  let inPlay = 0
  let net = 0
  for (const p of params.picks) {
    balance -= p.stake
    if (p.outcome.status === "pending") inPlay += p.stake
    else balance += p.outcome.payout
    if (p.outcome.status === "won" || p.outcome.status === "lost") net += p.outcome.payout - p.stake
  }
  return { balance, inPlay, net }
}

const sum = (picks: Pick[]) => picks.reduce((n, p) => n + p.stake, 0)
