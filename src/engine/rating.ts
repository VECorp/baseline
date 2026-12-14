/**
 * The Baseline Rating: a Glicko-2 rating shown on a 1.00-16.00 scale.
 *
 * Every player starts from their profile (NTRP level and years playing), with
 * a wide margin of doubt. Each win or loss moves the rating by how surprising
 * it was: beating a stronger player counts more than beating a weaker one, and
 * a player whose rating is still uncertain moves further than an established
 * one. The doubt (the deviation) shrinks with every match, so the rating gets
 * more accurate over time, and grows back slowly while a player is away.
 *
 * Ratings are derived data: always rebuilt by replaying every rated match in
 * order, so a corrected result or profile change never leaves stale numbers
 * behind. At community scale a full replay takes milliseconds.
 */
import { EngineError, type ResultType, type UserId } from "./types"

export const RATING_MIN = 1
export const RATING_MAX = 16

/** One rating point is this many points on the Glicko scale (so 1-16 spans 750-2250). */
const GLICKO_PER_POINT = 100
/** The Glicko scale's center (1500) on ours. */
const CENTER = 8.5
/** Glicko-2's conversion between the Glicko scale and its internal one. */
const GLICKO2_SCALE = 173.7178

/** How sure we are about a new player whose profile gives their level, and one whose doesn't. */
export const START_DEVIATION = 2.5
export const UNKNOWN_DEVIATION = 3.5
/** Even a player with hundreds of matches keeps a little doubt. */
export const MIN_DEVIATION = 0.3
/** A rating is provisional until its deviation drops to this (about five matches for a new player). */
export const PROVISIONAL_DEVIATION = 1.5

const START_VOLATILITY = 0.06
/** Glicko-2's tau: how much a run of surprising results can change a player's volatility. */
const TAU = 0.5
/** A rating period: doubt grows back by one period's volatility for each of these spent away. */
const PERIOD_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

export interface RatingState {
  /** On the 1-16 scale. */
  rating: number
  /** One standard deviation of doubt, in rating points. */
  deviation: number
  volatility: number
  /** Rated matches played. */
  matches: number
  wins: number
  losses: number
  /** ISO timestamp of the last rated match, or null before the first. */
  lastPlayedAt: string | null
}

export interface StartingRating {
  rating: number
  deviation: number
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

/** Walkovers and forfeits say nothing about relative strength; a DQ is a played loss. */
export function countsForRating(type: ResultType): boolean {
  return type === "played" || type === "dq"
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/**
 * Where a new player starts: their profile score (0..1, from NTRP level and
 * years playing, weighted the way admins set) mapped onto 3.00-10.50. NTRP 2.5
 * newcomers start near 3, NTRP 5.0+ veterans near 10. `knownLevel` is whether
 * the profile gives an NTRP level; without one the rating is far less sure.
 */
export function startingRating(prior: number, knownLevel: boolean): StartingRating {
  return {
    rating: 3 + 7.5 * clamp(prior, 0, 1),
    deviation: knownLevel ? START_DEVIATION : UNKNOWN_DEVIATION,
  }
}

/** A brand-new player with nothing known about them. */
export const DEFAULT_START: StartingRating = startingRating(0.5, false)

const toMu = (rating: number) => ((rating - CENTER) * GLICKO_PER_POINT) / GLICKO2_SCALE
const toRating = (mu: number) => CENTER + (mu * GLICKO2_SCALE) / GLICKO_PER_POINT
const toPhi = (deviation: number) => (deviation * GLICKO_PER_POINT) / GLICKO2_SCALE
const toDeviation = (phi: number) => (phi * GLICKO2_SCALE) / GLICKO_PER_POINT

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI))
const expected = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)))

/**
 * The chance that a player rated `a` beats one rated `b`, accounting for how
 * sure each rating is (two uncertain ratings give a less confident answer).
 */
export function winProbability(a: StartingRating, b: StartingRating): number {
  const phi = Math.sqrt(toPhi(a.deviation) ** 2 + toPhi(b.deviation) ** 2)
  return expected(toMu(a.rating), toMu(b.rating), phi)
}

/** Glicko-2's new volatility, by the Illinois algorithm (step 5 of Glickman's paper). */
function nextVolatility(phi: number, sigma: number, v: number, delta: number) {
  const a = Math.log(sigma * sigma)
  const f = (x: number) => {
    const ex = Math.exp(x)
    const d = phi * phi + v + ex
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * d * d) - (x - a) / (TAU * TAU)
  }
  let lo = a
  let hi: number
  if (delta * delta > phi * phi + v) {
    hi = Math.log(delta * delta - phi * phi - v)
  } else {
    let k = 1
    while (f(a - k * TAU) < 0) k += 1
    hi = a - k * TAU
  }
  let fLo = f(lo)
  let fHi = f(hi)
  for (let i = 0; i < 100 && Math.abs(hi - lo) > 1e-6; i += 1) {
    const mid = lo + ((lo - hi) * fLo) / (fHi - fLo)
    const fMid = f(mid)
    if (fMid * fHi <= 0) {
      lo = hi
      fLo = fHi
    } else {
      fLo /= 2
    }
    hi = mid
    fHi = fMid
  }
  return Math.exp(lo / 2)
}

/** Doubt grows back while a player is away: one period's volatility per PERIOD_DAYS, up to where they started. */
function afterTimeAway(state: RatingState, at: string, cap: number) {
  if (!state.lastPlayedAt) return
  const periods = Math.max(0, (Date.parse(at) - Date.parse(state.lastPlayedAt)) / (PERIOD_DAYS * DAY_MS))
  if (periods <= 0) return
  const phi = Math.sqrt(toPhi(state.deviation) ** 2 + periods * state.volatility ** 2)
  state.deviation = Math.min(toDeviation(phi), cap)
}

/** Glicko-2 for one player after one match against an opponent of (muJ, phiJ). */
function update(state: RatingState, muJ: number, phiJ: number, score: 0 | 1) {
  const mu = toMu(state.rating)
  const phi = toPhi(state.deviation)
  const gJ = g(phiJ)
  const e = expected(mu, muJ, phiJ)
  const v = 1 / (gJ * gJ * e * (1 - e))
  const delta = v * gJ * (score - e)
  const sigma = nextVolatility(phi, state.volatility, v, delta)
  const phiStar = Math.sqrt(phi * phi + sigma * sigma)
  const phiNext = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v)
  const muNext = mu + phiNext * phiNext * gJ * (score - e)
  state.rating = clamp(toRating(muNext), RATING_MIN, RATING_MAX)
  state.deviation = Math.max(toDeviation(phiNext), MIN_DEVIATION)
  state.volatility = sigma
}

function compareMatches(a: RatedMatch, b: RatedMatch): number {
  if (a.completedAt !== b.completedAt) return a.completedAt < b.completedAt ? -1 : 1
  if (a.matchId !== b.matchId) return a.matchId < b.matchId ? -1 : 1
  return 0
}

/**
 * Replays rated matches in (completedAt, matchId) order, then adds the doubt
 * of each player's time away up to `asOf`.
 *
 * Each player starts at `starts.get(userId)`, or DEFAULT_START. A doubles side
 * plays as one: its rating is its players' mean and its doubt their combined
 * one, and each player's own rating moves against the other side's.
 */
export function replayRatings(
  history: readonly RatedMatch[],
  starts: ReadonlyMap<UserId, StartingRating> = new Map(),
  asOf?: Date
): Map<UserId, RatingState> {
  const states = new Map<UserId, RatingState>()
  const startOf = (userId: UserId) => starts.get(userId) ?? DEFAULT_START
  const stateOf = (userId: UserId): RatingState => {
    let state = states.get(userId)
    if (!state) {
      const start = startOf(userId)
      state = {
        rating: start.rating,
        deviation: start.deviation,
        volatility: START_VOLATILITY,
        matches: 0,
        wins: 0,
        losses: 0,
        lastPlayedAt: null,
      }
      states.set(userId, state)
    }
    return state
  }
  const side = (players: RatingState[]) => ({
    mu: players.reduce((sum, p) => sum + toMu(p.rating), 0) / players.length,
    phi: Math.sqrt(players.reduce((sum, p) => sum + toPhi(p.deviation) ** 2, 0) / players.length),
  })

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
    for (const [id, state] of [
      ...match.sideA.map((id, i) => [id, a[i]] as const),
      ...match.sideB.map((id, i) => [id, b[i]] as const),
    ]) {
      afterTimeAway(state, match.completedAt, startOf(id).deviation)
    }
    // Both sides are judged on where things stood before the match.
    const before = { a: side(a), b: side(b) }
    const scoreA = match.winner === "A" ? 1 : 0
    for (const state of a) update(state, before.b.mu, before.b.phi, scoreA)
    for (const state of b) update(state, before.a.mu, before.a.phi, scoreA === 1 ? 0 : 1)
    for (const state of [...a, ...b]) {
      state.matches += 1
      state.lastPlayedAt = match.completedAt
    }
    for (const state of match.winner === "A" ? a : b) state.wins += 1
    for (const state of match.winner === "A" ? b : a) state.losses += 1
  }
  if (asOf) {
    for (const [id, state] of states) afterTimeAway(state, asOf.toISOString(), startOf(id).deviation)
  }
  return states
}

/** Whether a rating still rests on too few results to trust. */
export const isProvisional = (deviation: number) => deviation > PROVISIONAL_DEVIATION

/** How sure the rating is, 0-100%: 0 for a brand-new unknown player, 100 at the floor. */
export function reliability(deviation: number): number {
  return Math.round(clamp((UNKNOWN_DEVIATION - deviation) / (UNKNOWN_DEVIATION - MIN_DEVIATION), 0, 1) * 100)
}
