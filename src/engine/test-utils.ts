/** Helpers shared by the engine's tests. Not exported from the engine. */
import { generateBracket, type GenerateOptions } from "./bracket/generate"
import { recordResult } from "./bracket/results"
import { resolve } from "./bracket/resolve"
import type { BracketState, EntryId, ResolvedMatch, Score } from "./types"

/** e1..eN, e1 strongest. */
export function makeEntries(count: number) {
  return Array.from({ length: count }, (_, i) => ({ id: `e${i + 1}`, strength: 2000 - i * 10 }))
}

export function makeBracket(count: number, options: Partial<GenerateOptions> = {}): BracketState {
  const result = generateBracket(makeEntries(count), { thirdPlace: false, draw: "strict", rngSeed: 1, ...options })
  if (!result.ok) throw result.error
  return result.value
}

export function readyMatches(state: BracketState): ResolvedMatch[] {
  return resolve(state).matches.filter((m) => m.status === "ready")
}

export type WinnerPicker = (match: ResolvedMatch, state: BracketState) => EntryId

/** The better seed wins. */
export const favouriteWins: WinnerPicker = (match, state) => {
  const [a, b] = match.sides as [EntryId, EntryId]
  return state.seeds[a] <= state.seeds[b] ? a : b
}

export function scoreFor(match: ResolvedMatch, winner: EntryId): Score {
  const winnerFirst = match.sides[0] === winner
  return winnerFirst ? { mode: "series", a: 2, b: 1 } : { mode: "series", a: 1, b: 2 }
}

/** Plays matches until nothing is ready, returning the final state. */
export function playAll(state: BracketState, pick: WinnerPicker = favouriteWins, limit = Infinity): BracketState {
  let current = state
  let played = 0
  for (;;) {
    const ready = readyMatches(current)
    if (ready.length === 0 || played >= limit) return current
    const match = ready[0]
    const winner = pick(match, current)
    const result = recordResult(current, match.key, { winner, score: scoreFor(match, winner) })
    if (!result.ok) throw result.error
    current = result.value
    played++
  }
}

export function playMatch(state: BracketState, key: ResolvedMatch["key"], winner: EntryId): BracketState {
  const match = resolve(state).byKey.get(key)
  if (!match) throw new Error(`no match ${key}`)
  const result = recordResult(state, key, { winner, score: scoreFor(match, winner) })
  if (!result.ok) throw result.error
  return result.value
}
