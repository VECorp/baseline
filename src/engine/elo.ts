/**
 * Elo ratings from actual Baseline results.
 *
 * Ratings are derived data: they are always rebuilt by replaying every rated
 * match in order, so a corrected result or profile change never leaves stale
 * numbers behind. At community scale a full replay takes milliseconds.
 */
import { EngineError, type ResultType, type UserId } from "./types"

export interface RatingState {
  rating: number
  /** Number of rated matches played. */
  matches: number
}

export interface RatedMatch {
  matchId: string
  /** ISO timestamp; replay order is (completedAt, matchId). */
  completedAt: string
  sideA: UserId[]
  sideB: UserId[]
  winner: "A" | "B"
  type: ResultType
}

export interface EloConfig {
  /** K-factor while a player has fewer than `provisionalMatches` rated matches. */
  kProvisional: number
  kEstablished: number
  provisionalMatches: number
}

export const DEFAULT_ELO_CONFIG: EloConfig = {
  kProvisional: 40,
  kEstablished: 20,
  provisionalMatches: 10,
}

export const DEFAULT_RATING = 1000

/** Walkovers and forfeits say nothing about relative strength; a DQ is a played loss. */
export function countsForRating(type: ResultType): boolean {
  return type === "played" || type === "dq"
}

/** Probability that a side rated `ra` beats a side rated `rb`. */
export function expectedScore(ra: number, rb: number): number {
  return 1 / (1 + 10 ** ((rb - ra) / 400))
}

function compareMatches(a: RatedMatch, b: RatedMatch): number {
  if (a.completedAt !== b.completedAt) return a.completedAt < b.completedAt ? -1 : 1
  if (a.matchId !== b.matchId) return a.matchId < b.matchId ? -1 : 1
  return 0
}

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length

/**
 * Replays rated matches in (completedAt, matchId) order.
 *
 * Each player starts at `initialRatings.get(userId)` (their profile rating),
 * or DEFAULT_RATING. Team sides use the mean member rating and every member
 * receives the same change, computed with the members' mean K-factor.
 */
export function replayRatings(
  history: readonly RatedMatch[],
  initialRatings: ReadonlyMap<UserId, number> = new Map(),
  config: EloConfig = DEFAULT_ELO_CONFIG
): Map<UserId, RatingState> {
  const states = new Map<UserId, RatingState>()
  const stateOf = (userId: UserId): RatingState => {
    let state = states.get(userId)
    if (!state) {
      state = { rating: initialRatings.get(userId) ?? DEFAULT_RATING, matches: 0 }
      states.set(userId, state)
    }
    return state
  }
  const kOf = (state: RatingState) =>
    state.matches < config.provisionalMatches ? config.kProvisional : config.kEstablished

  for (const match of [...history].sort(compareMatches)) {
    if (!countsForRating(match.type)) continue
    if (match.sideA.length === 0 || match.sideB.length === 0) {
      throw new EngineError("INVALID_INPUT", `Rated match ${match.matchId} has an empty side`)
    }
    if (match.sideA.some((id) => match.sideB.includes(id))) {
      throw new EngineError("INVALID_INPUT", `Rated match ${match.matchId} has a player on both sides`)
    }

    const a = match.sideA.map(stateOf)
    const b = match.sideB.map(stateOf)
    const expectedA = expectedScore(mean(a.map((s) => s.rating)), mean(b.map((s) => s.rating)))
    const actualA = match.winner === "A" ? 1 : 0
    const deltaA = mean(a.map(kOf)) * (actualA - expectedA)
    const deltaB = mean(b.map(kOf)) * (expectedA - actualA)

    for (const state of a) {
      state.rating += deltaA
      state.matches += 1
    }
    for (const state of b) {
      state.rating += deltaB
      state.matches += 1
    }
  }
  return states
}
