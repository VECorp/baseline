/**
 * Live tennis scoring. A match's live score is the list of who won each point,
 * replayed from the start: points, games, sets, tiebreaks and who serves all
 * follow from it, so "undo" is dropping the last point.
 */

export type Side = "a" | "b"

export const other = (side: Side): Side => (side === "a" ? "b" : "a")

export type ScoringFormat = {
  /** Sets in the match (best of). */
  bestOf: 3 | 5 | 1
  /** No-ad: at deuce the next point wins the game. */
  noAd: boolean
  /** The deciding set is a tiebreak to 10 instead of a full set. */
  finalSetMatchTiebreak: boolean
}

export type ScoringFormatKey = "bo3_mtb" | "bo3" | "bo3_noad_mtb"

export const SCORING_FORMATS: Record<ScoringFormatKey, { label: string; description: string; format: ScoringFormat }> =
  {
    bo3_mtb: {
      label: "Best of 3, match tiebreak",
      description: "Two sets with a tiebreak at 6-6; a tiebreak to 10 instead of a third set.",
      format: { bestOf: 3, noAd: false, finalSetMatchTiebreak: true },
    },
    bo3: {
      label: "Best of 3 sets",
      description: "Three full sets, each with a tiebreak at 6-6.",
      format: { bestOf: 3, noAd: false, finalSetMatchTiebreak: false },
    },
    bo3_noad_mtb: {
      label: "Best of 3, no-ad, match tiebreak",
      description: "Deciding point at deuce, a tiebreak at 6-6, and a tiebreak to 10 instead of a third set.",
      format: { bestOf: 3, noAd: true, finalSetMatchTiebreak: true },
    },
  }

export const DEFAULT_SCORING: ScoringFormatKey = "bo3_mtb"
export const SCORING_KEYS = Object.keys(SCORING_FORMATS) as ScoringFormatKey[]

const GAMES_PER_SET = 6
const TIEBREAK_TO = 7
const MATCH_TIEBREAK_TO = 10

/**
 * One set's games. A set decided by a tiebreak at 6-6 keeps the tiebreak's
 * points; a match tiebreak (played instead of a deciding set) stores its points
 * as the set's score, e.g. 10-7.
 */
export type SetScore = { a: number; b: number; tiebreak?: { a: number; b: number }; matchTiebreak?: boolean }

export type LiveScore = {
  /** Finished sets. */
  sets: SetScore[]
  /** The set being played (games), or null once the match is over. */
  current: { a: number; b: number; matchTiebreak: boolean } | null
  /** Points in the current game, or in the tiebreak when one is on. */
  points: { a: number; b: number }
  /** A tiebreak (at 6-6, or the match tiebreak) is being played. */
  tiebreak: boolean
  /** Who serves the next point (null once the match is over). */
  server: Side | null
  setsWon: { a: number; b: number }
  winner: Side | null
  pointsPlayed: number
}

const setsToWin = (format: ScoringFormat) => Math.floor(format.bestOf / 2) + 1

/** Who serves point `n` (0 = the first) of a tiebreak that `first` started serving: one, then two each. */
export function tiebreakServer(first: Side, n: number): Side {
  return Math.floor((n + 1) / 2) % 2 === 0 ? first : other(first)
}

/** Replays a match from who won each point. Points after the match ended are ignored. */
export function replayScore(format: ScoringFormat, firstServer: Side, points: readonly Side[]): LiveScore {
  const sets: SetScore[] = []
  const setsWon = { a: 0, b: 0 }
  let games = { a: 0, b: 0 }
  let pts = { a: 0, b: 0 }
  // Who serves the next regular game.
  let server: Side = firstServer
  // Who served the first point of the tiebreak in progress.
  let tiebreakFirst: Side | null = null
  let winner: Side | null = null
  let played = 0
  const need = setsToWin(format)

  const isMatchTiebreak = () =>
    format.finalSetMatchTiebreak && setsWon.a === need - 1 && setsWon.b === need - 1 && format.bestOf > 1

  const finishSet = (won: Side, set: SetScore) => {
    sets.push(set)
    setsWon[won]++
    games = { a: 0, b: 0 }
    pts = { a: 0, b: 0 }
    if (setsWon[won] >= need) winner = won
  }

  for (const p of points) {
    if (winner) break
    played++
    const o = other(p)
    const matchTb = isMatchTiebreak()
    const inTiebreak = matchTb || (games.a === GAMES_PER_SET && games.b === GAMES_PER_SET)

    if (inTiebreak) {
      tiebreakFirst ??= server
      pts[p]++
      const target = matchTb ? MATCH_TIEBREAK_TO : TIEBREAK_TO
      if (pts[p] >= target && pts[p] - pts[o] >= 2) {
        // Whoever served first in the tiebreak receives first in the next set.
        server = other(tiebreakFirst)
        tiebreakFirst = null
        if (matchTb) finishSet(p, { a: pts.a, b: pts.b, matchTiebreak: true })
        else {
          const set = { a: games.a, b: games.b, tiebreak: { a: pts.a, b: pts.b } }
          set[p]++
          finishSet(p, set)
        }
      }
      continue
    }

    pts[p]++
    const gameWon = pts[p] >= 4 && (pts[p] - pts[o] >= 2 || format.noAd)
    if (!gameWon) continue
    games[p]++
    pts = { a: 0, b: 0 }
    server = other(server)
    if (games[p] >= GAMES_PER_SET && games[p] - games[o] >= 2) finishSet(p, { a: games.a, b: games.b })
  }

  const over = winner !== null
  const matchTb = !over && isMatchTiebreak()
  const tiebreak = !over && (matchTb || (games.a === GAMES_PER_SET && games.b === GAMES_PER_SET))
  const nextServer: Side | null = over
    ? null
    : tiebreak
      ? tiebreakServer(tiebreakFirst ?? server, pts.a + pts.b)
      : server
  return {
    sets,
    current: over ? null : { a: games.a, b: games.b, matchTiebreak: matchTb },
    points: pts,
    tiebreak,
    server: nextServer,
    setsWon,
    winner,
    pointsPlayed: played,
  }
}

/** How a side's points in the current game read: 0, 15, 30, 40 or AD (tiebreak points as numbers). */
export function pointLabel(score: LiveScore, side: Side, format: ScoringFormat): string {
  const mine = score.points[side]
  if (score.tiebreak) return String(mine)
  const theirs = score.points[other(side)]
  if (mine >= 3 && theirs >= 3 && !format.noAd) {
    if (mine === theirs) return "40"
    return mine > theirs ? "AD" : ""
  }
  return ["0", "15", "30", "40"][Math.min(mine, 3)]
}

/** "Deuce", "Deciding point", "Set point", "Match point" or null: what's on the next point. */
export function situation(score: LiveScore, format: ScoringFormat): string | null {
  if (score.winner || !score.current) return null
  const { a, b } = score.points
  if (!score.tiebreak && a >= 3 && b >= 3 && a === b) return format.noAd ? "Deciding point" : "Deuce"
  for (const side of ["a", "b"] as const) {
    if (winsNextPoint(score, side, format)) {
      const next = replayStep(score, side, format)
      if (next.match) return "Match point"
      if (next.set) return "Set point"
    }
  }
  return null
}

/** Whether `side` winning the next point would end the current game (or tiebreak). */
function winsNextPoint(score: LiveScore, side: Side, format: ScoringFormat) {
  const mine = score.points[side] + 1
  const theirs = score.points[other(side)]
  if (score.tiebreak) {
    const target = score.current?.matchTiebreak ? MATCH_TIEBREAK_TO : TIEBREAK_TO
    return mine >= target && mine - theirs >= 2
  }
  return mine >= 4 && (mine - theirs >= 2 || format.noAd)
}

/** What winning the current game (or tiebreak) would win: the set, and with it the match. */
function replayStep(score: LiveScore, side: Side, format: ScoringFormat) {
  const current = score.current!
  const games = current[side] + 1
  const theirs = current[other(side)]
  const set = score.tiebreak || (games >= GAMES_PER_SET && games - theirs >= 2)
  return { set, match: set && score.setsWon[side] + 1 >= setsToWin(format) }
}

/** The match's games per set, e.g. "6-4 3-6 [10-7]", from side a's point of view. */
export function setsText(sets: readonly SetScore[], flip = false): string {
  return sets
    .map((s) => {
      const [x, y] = flip ? [s.b, s.a] : [s.a, s.b]
      if (s.matchTiebreak) return `[${x}-${y}]`
      const tb = s.tiebreak ? `(${Math.min(s.tiebreak.a, s.tiebreak.b)})` : ""
      return `${x}-${y}${tb}`
    })
    .join(" ")
}
