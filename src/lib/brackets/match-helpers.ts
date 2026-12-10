import type { Score } from "@/engine"

import type { DivisionView, MatchView } from "./view-model"

/** Every match in a division in bracket order, with the 3rd-place match last. */
export function allMatches(division: DivisionView): MatchView[] {
  return [...division.rounds.flatMap((r) => r.matches), ...(division.thirdPlace ? [division.thirdPlace] : [])]
}

/** Games won in the series, e.g. "2-1", from one side's point of view. */
export function formatScore(score: Score, index: 0 | 1): string {
  return index === 0 ? `${score.a}-${score.b}` : `${score.b}-${score.a}`
}

/** A match's compact score from one side, or how it ended when it wasn't played out. */
export function scoreFor(match: MatchView, index: 0 | 1): string | null {
  if (!match.score || (match.resultType && match.resultType !== "played")) return match.resultNote
  return formatScore(match.score, index)
}

/** Matches still to play that have a start time, soonest first. */
export function scheduledMatches(divisions: DivisionView[]) {
  return divisions
    .flatMap((division) => allMatches(division).map((match) => ({ division, match })))
    .filter(({ match }) => match.scheduledAt && (match.status === "ready" || match.status === "pending"))
    .sort((a, b) => a.match.scheduledAt!.localeCompare(b.match.scheduledAt!))
}
