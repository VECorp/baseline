/**
 * Score validation. A score is games won in a best-of series, oriented to the
 * result's participants: `a` belongs to participants[0].
 */
import type { ResultType, Score } from "./types"

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0

/**
 * Returns a human-readable problem with the score, or null if it is valid.
 *
 * For a played match the score must agree with the winner (`winnerIndex` is
 * 0 or 1 into the participants). Walkovers, forfeits and DQs only need a
 * well-formed score, if one is given at all.
 */
export function validateScore(score: Score | undefined, winnerIndex: 0 | 1, type: ResultType): string | null {
  if (!score) return type === "played" ? "Enter the games won" : null
  if (score.mode !== "series") return "Scores are games won in a series"
  if (!isCount(score.a) || !isCount(score.b)) return "Games won must be whole numbers of 0 or more"
  if (type !== "played") return null
  if (score.a === score.b) return "A series can't end level"
  const winnerAhead = winnerIndex === 0 ? score.a > score.b : score.b > score.a
  return winnerAhead ? null : "The winner must win more games"
}
