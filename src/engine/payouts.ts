/**
 * Prize money, in integer cents only, so totals are always exact.
 *
 * - Fixed structures pay the configured amount per place.
 * - Percent structures pay floor(pool * sum(bp) / 10000) in total, split
 *   between places by the largest-remainder method.
 * - Entrants tied over several places split the pooled amounts for those
 *   places; spare cents go to the better-seeded entrants first.
 */
import { EngineError, type EntryId, type PlacementGroup } from "./types"

export type PayoutStructure =
  /** cents[0] is 1st place. */
  | { kind: "fixed"; cents: number[] }
  /** Basis points per place (10000 = 100%); must sum to at most 10000. */
  | { kind: "percent"; basisPoints: number[] }

export interface PayoutLine {
  entryId: EntryId
  placeFrom: number
  placeTo: number
  cents: number
}

const isCents = (n: number) => Number.isSafeInteger(n) && n >= 0

export function validatePayoutStructure(structure: PayoutStructure): string | null {
  if (structure.kind === "fixed") {
    if (!structure.cents.every(isCents)) return "Payout amounts must be whole cents of 0 or more"
    return null
  }
  if (!structure.basisPoints.every((bp) => Number.isInteger(bp) && bp >= 0)) {
    return "Percentages must be 0 or more (in hundredths of a percent)"
  }
  const total = structure.basisPoints.reduce((sum, bp) => sum + bp, 0)
  return total > 10000 ? "Payout percentages can't add up to more than 100%" : null
}

/** Amount for each place (index 0 = 1st), given the prize pool for percent structures. */
export function placeAmounts(structure: PayoutStructure, poolCents: number): number[] {
  const problem = validatePayoutStructure(structure)
  if (problem) throw new EngineError("INVALID_INPUT", problem)
  if (structure.kind === "fixed") return [...structure.cents]
  if (!isCents(poolCents) || poolCents * 10000 > Number.MAX_SAFE_INTEGER) {
    throw new EngineError("INVALID_INPUT", "The prize pool must be whole cents of 0 or more")
  }

  const bp = structure.basisPoints
  const totalBp = bp.reduce((sum, v) => sum + v, 0)
  if (totalBp === 0) return bp.map(() => 0)
  const total = Math.floor((poolCents * totalBp) / 10000)
  const amounts = bp.map((v) => Math.floor((total * v) / totalBp))
  const remainders = bp.map((v, place) => ({ place, rem: (total * v) % totalBp }))
  let spare = total - amounts.reduce((sum, v) => sum + v, 0)
  remainders.sort((a, b) => b.rem - a.rem || a.place - b.place)
  for (const { place } of remainders) {
    if (spare === 0) break
    amounts[place] += 1
    spare -= 1
  }
  return amounts
}

/**
 * Splits per-place amounts between placement groups. `seedOrder` lists entries
 * best seed first and decides who gets spare cents in a tie. Places nobody
 * reached are returned as `unclaimedCents`. Only lines with money are returned.
 */
export function allocatePayouts(
  groups: readonly PlacementGroup[],
  perPlace: readonly number[],
  seedOrder: readonly EntryId[] = []
): { payouts: PayoutLine[]; unclaimedCents: number } {
  if (!perPlace.every(isCents)) throw new EngineError("INVALID_INPUT", "Place amounts must be whole cents")
  const seedRank = new Map(seedOrder.map((id, i) => [id, i]))
  const rankOf = (id: EntryId) => seedRank.get(id) ?? Number.MAX_SAFE_INTEGER
  const amountAt = (place: number) => perPlace[place - 1] ?? 0

  const payouts: PayoutLine[] = []
  const covered = new Set<number>()
  for (const group of [...groups].sort((a, b) => a.place - b.place)) {
    if (group.span !== undefined && group.span !== group.entries.length) {
      throw new EngineError("INVALID_INPUT", "Payouts need final standings, but a round is still being played")
    }
    const placeTo = group.place + group.entries.length - 1
    let pooled = 0
    for (let place = group.place; place <= placeTo; place++) {
      if (covered.has(place)) throw new EngineError("INVALID_INPUT", `Place ${place} is claimed twice`)
      covered.add(place)
      pooled += amountAt(place)
    }
    if (pooled === 0) continue
    const entries = [...group.entries].sort((a, b) => rankOf(a) - rankOf(b) || (a < b ? -1 : 1))
    const share = Math.floor(pooled / entries.length)
    const spare = pooled - share * entries.length
    entries.forEach((entryId, i) => {
      const cents = share + (i < spare ? 1 : 0)
      if (cents > 0) payouts.push({ entryId, placeFrom: group.place, placeTo, cents })
    })
  }

  let unclaimedCents = 0
  perPlace.forEach((cents, i) => {
    if (!covered.has(i + 1)) unclaimedCents += cents
  })
  return { payouts, unclaimedCents }
}

/** How a percent prize becomes what each winning player takes home. */
export interface PrizeRule {
  /** The most one player can win, in cents (e.g. 50x the entry fee); null for no cap. */
  capPerPlayerCents: number | null
  /** Each share rounds up to a multiple of this many cents: 100 rounds up to the next dollar. */
  roundUpTo: number
}

export interface PlayerPrizeLine extends PayoutLine {
  /** Players on the entry. Each takes home `perPlayerCents`, so `cents` = perPlayerCents x players. */
  players: number
  perPlayerCents: number
}

const ceilDiv = (a: number, b: number) => Math.floor((a + b - 1) / b)

/**
 * Turns each entry's share of a percent pool into equal shares for its players:
 * rounded up (the house covers the difference) and capped per player. Rounding
 * never pays out more than the pool. When it would, shares round to the cent,
 * and as a last resort down to the cent.
 */
export function playerPrizes(
  lines: readonly PayoutLine[],
  playersOf: (entryId: EntryId) => number,
  rule: PrizeRule,
  poolCents: number
): PlayerPrizeLine[] {
  if (!Number.isSafeInteger(rule.roundUpTo) || rule.roundUpTo < 1) {
    throw new EngineError("INVALID_INPUT", "Rounding must be a whole number of cents")
  }
  if (rule.capPerPlayerCents !== null && !isCents(rule.capPerPlayerCents)) {
    throw new EngineError("INVALID_INPUT", "The prize cap must be whole cents")
  }
  if (!isCents(poolCents)) throw new EngineError("INVALID_INPUT", "The prize pool must be whole cents of 0 or more")

  const shares = (unit: number, round: "up" | "down") =>
    lines.map((line): PlayerPrizeLine => {
      const players = Math.max(1, Math.floor(playersOf(line.entryId)))
      const units = round === "up" ? ceilDiv(line.cents, players * unit) : Math.floor(line.cents / (players * unit))
      let perPlayerCents = units * unit
      if (rule.capPerPlayerCents !== null) perPlayerCents = Math.min(perPlayerCents, rule.capPerPlayerCents)
      return { ...line, players, perPlayerCents, cents: perPlayerCents * players }
    })
  const total = (result: PlayerPrizeLine[]) => result.reduce((sum, line) => sum + line.cents, 0)

  for (const attempt of [shares(rule.roundUpTo, "up"), shares(1, "up")]) {
    if (total(attempt) <= poolCents) return attempt
  }
  return shares(1, "down")
}

/**
 * What 1st place takes from a percent pool of `poolCents`, for an entry of
 * `players`: the whole entry's prize and each player's share.
 */
export function winnerPrize(
  structure: PayoutStructure,
  poolCents: number,
  players: number,
  rule: PrizeRule
): { entryCents: number; perPlayerCents: number } {
  const [first = 0] = placeAmounts(structure, poolCents)
  if (structure.kind === "fixed") {
    return { entryCents: first, perPlayerCents: Math.floor(first / Math.max(1, players)) }
  }
  const [line] = playerPrizes(
    [{ entryId: "winner", placeFrom: 1, placeTo: 1, cents: first }],
    () => players,
    rule,
    poolCents
  )
  return { entryCents: line.cents, perPlayerCents: line.perPlayerCents }
}
