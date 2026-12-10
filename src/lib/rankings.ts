/**
 * Ranking points, the way the ATP Tour does it in tennis: a bracket's size
 * sets what winning it is worth, and how far a player got sets their share. A
 * player's ranking adds up their best results from the last 52 weeks, so it
 * rewards playing well over playing often, and old results drop off.
 */

/** A result counts toward a ranking for this long after its bracket finishes. */
export const RANKING_WEEKS = 52
/** How many of a player's results count (their best ones). */
export const BEST_RESULTS = 10

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

/** What winning a bracket is worth, by how many entries (players or teams) it had. Biggest first. */
export const WINNER_POINTS = [
  { minEntries: 64, points: 2000 },
  { minEntries: 32, points: 1000 },
  { minEntries: 16, points: 500 },
  { minEntries: 8, points: 250 },
  { minEntries: 4, points: 100 },
  { minEntries: 2, points: 50 },
] as const

/** The share of the winner's points for each finish: winner, final, semifinal, quarterfinal, last 16, 32 and 64. */
export const ROUND_SHARES = [
  { label: "Winner", share: 1 },
  { label: "Final", share: 0.65 },
  { label: "Semifinal", share: 0.4 },
  { label: "Quarterfinal", share: 0.2 },
  { label: "Last 16", share: 0.1 },
  { label: "Last 32", share: 0.05 },
  { label: "Last 64", share: 0.025 },
] as const

export function winnerPoints(entries: number): number {
  return WINNER_POINTS.find((tier) => entries >= tier.minEntries)?.points ?? 0
}

/**
 * How far a finish got, counted back from the end: 0 won it, 1 lost the final,
 * 2 the semifinals (3rd-4th), 3 the quarterfinals (5th-8th), and so on. Round
 * robin and double elimination places map the same way.
 */
export function roundFromEnd(placeFrom: number): number {
  return Math.ceil(Math.log2(placeFrom))
}

/**
 * Points for finishing `placeFrom` (the best place of a shared one, e.g. 3 for
 * 3rd-4th) in a bracket of `entries`. Anyone who finishes a real bracket gets
 * at least a point; past the last 64, each round is worth half the one before.
 */
export function rankingPoints(placeFrom: number, entries: number): number {
  const top = winnerPoints(entries)
  if (!top || placeFrom < 1 || placeFrom > entries) return 0
  const round = roundFromEnd(placeFrom)
  const last = ROUND_SHARES.length - 1
  const share = round <= last ? ROUND_SHARES[round].share : ROUND_SHARES[last].share / 2 ** (round - last)
  return Math.max(1, Math.round(top * share))
}

/** A ranking total: the best `BEST_RESULTS` results added up. */
export function rankingTotal(points: readonly number[]): number {
  return [...points]
    .sort((a, b) => b - a)
    .slice(0, BEST_RESULTS)
    .reduce((sum, p) => sum + p, 0)
}

/** When the results that count toward a ranking as of `asOf` start (exclusive). */
export function rankingWindowStart(asOf: Date): Date {
  return new Date(asOf.getTime() - RANKING_WEEKS * WEEK_MS)
}

/** The same moment a week earlier: rankings show each player's move since then. */
export function weekBefore(asOf: Date): Date {
  return new Date(asOf.getTime() - WEEK_MS)
}
