/**
 * What a live scoreboard shows, built from a match's points (see
 * src/engine/tennis-score.ts). Shared by the umpire's screen, the public
 * scoreboards and the bracket.
 */
import {
  pointLabel,
  replayScore,
  setsText,
  situation,
  type ScoringFormat,
  type Side,
} from "@/engine/tennis-score"

export type ScoreboardSet = {
  /** Games (or match tiebreak points), [side 0, side 1]. */
  games: [number, number]
  /** The losing side's tiebreak points when the set went to a tiebreak at 6-6, e.g. 7-6 (5). */
  tiebreakLoser: number | null
  matchTiebreak: boolean
  /** The set is being played now. */
  current: boolean
}

export type Scoreboard = {
  sets: ScoreboardSet[]
  /** Points in the current game: "0", "15", "30", "40", "AD", or tiebreak points. Null once it's over. */
  points: [string, string] | null
  /** Which side serves next (0 or 1), null once it's over. */
  server: 0 | 1 | null
  winner: 0 | 1 | null
  /** "Deuce", "Set point", "Match point"... */
  situation: string | null
  tiebreak: boolean
  setsWon: [number, number]
  pointsPlayed: number
  /** "6-4 3-6 [10-7]" from side 0's point of view. */
  text: string
}

const index = (side: Side | null): 0 | 1 | null => (side === null ? null : side === "a" ? 0 : 1)

export function buildScoreboard(format: ScoringFormat, firstServer: Side, points: readonly Side[]): Scoreboard {
  const s = replayScore(format, firstServer, points)
  const sets: ScoreboardSet[] = s.sets.map((set) => ({
    games: [set.a, set.b],
    tiebreakLoser: set.tiebreak ? Math.min(set.tiebreak.a, set.tiebreak.b) : null,
    matchTiebreak: Boolean(set.matchTiebreak),
    current: false,
  }))
  if (s.current) {
    // A match tiebreak in progress shows its points as the set's score.
    const games: [number, number] = s.current.matchTiebreak ? [s.points.a, s.points.b] : [s.current.a, s.current.b]
    sets.push({ games, tiebreakLoser: null, matchTiebreak: s.current.matchTiebreak, current: true })
  }
  return {
    sets,
    points: s.winner ? null : [pointLabel(s, "a", format), pointLabel(s, "b", format)],
    server: index(s.server),
    winner: index(s.winner),
    situation: situation(s, format),
    tiebreak: s.tiebreak,
    setsWon: [s.setsWon.a, s.setsWon.b],
    pointsPlayed: s.pointsPlayed,
    text: setsText(s.sets),
  }
}
