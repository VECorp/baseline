/** Recording and correcting match results. */
import { validateScore } from "../scoring"
import {
  fail,
  ok,
  type BracketState,
  type EntryId,
  type MatchKey,
  type RecordedResult,
  type ResolvedMatch,
  type Result,
  type ResultType,
  type Score,
} from "../types"
import { resolve } from "./resolve"

export interface ResultInput {
  winner: EntryId
  /** Defaults to "played". */
  type?: ResultType
  /** Oriented to the match's current sides (score.a belongs to sides[0]). */
  score?: Score
}

export interface InvalidatedResult {
  key: MatchKey
  result: RecordedResult
}

function buildResult(match: ResolvedMatch, input: ResultInput): Result<RecordedResult> {
  const [a, b] = match.sides
  if (!a || !b) return fail("MATCH_NOT_READY", `Match ${match.key} doesn't have two entrants yet`)
  if (input.winner !== a && input.winner !== b) {
    return fail("INVALID_WINNER", `The winner must be one of the two entrants in match ${match.key}`)
  }
  const type = input.type ?? "played"
  const problem = validateScore(input.score, input.winner === a ? 0 : 1, type)
  if (problem) return fail("INVALID_SCORE", problem)
  return ok({ winner: input.winner, participants: [a, b], type, ...(input.score ? { score: input.score } : {}) })
}

function withResult(state: BracketState, key: MatchKey, result: RecordedResult | null): BracketState {
  const results = { ...state.results }
  if (result) results[key] = result
  else delete results[key]
  return { ...state, results }
}

/**
 * Removes every stored result that no longer fits the bracket, repeating until
 * stable (clearing a semifinal makes the final's result invalid too).
 */
export function cascadeInvalidations(state: BracketState): { state: BracketState; removed: InvalidatedResult[] } {
  let current = state
  const removed: InvalidatedResult[] = []
  for (let guard = 0; guard <= state.nodes.length; guard++) {
    const { conflicts } = resolve(current)
    if (conflicts.length === 0) return { state: current, removed }
    const results = { ...current.results }
    for (const conflict of conflicts) {
      delete results[conflict.key]
      removed.push({ key: conflict.key, result: conflict.result })
    }
    current = { ...current, results }
  }
  return { state: current, removed }
}

/** Records the result of a match that is ready to play. The winner then advances. */
export function recordResult(state: BracketState, key: MatchKey, input: ResultInput): Result<BracketState> {
  const match = resolve(state).byKey.get(key)
  if (!match) return fail("UNKNOWN_MATCH", `No match ${key}`)
  if (match.status === "completed") {
    return fail("MATCH_ALREADY_DECIDED", `Match ${key} already has a result; correct it instead`)
  }
  if (match.status !== "ready") return fail("MATCH_NOT_READY", `Match ${key} isn't ready to be played`)
  const result = buildResult(match, input)
  if (!result.ok) return result
  return ok(withResult(state, key, result.value))
}

function plannedCorrection(
  state: BracketState,
  key: MatchKey,
  input: ResultInput | null
): Result<{ state: BracketState; invalidated: InvalidatedResult[] }> {
  const match = resolve(state).byKey.get(key)
  if (!match) return fail("UNKNOWN_MATCH", `No match ${key}`)
  if (!match.result) return fail("MATCH_HAS_NO_RESULT", `Match ${key} has no recorded result to correct`)

  let next: BracketState
  if (input) {
    const result = buildResult(match, input)
    if (!result.ok) return result
    next = withResult(state, key, result.value)
  } else {
    next = withResult(state, key, null)
  }
  const { state: cleaned, removed } = cascadeInvalidations(next)
  return ok({ state: cleaned, invalidated: removed })
}

/**
 * Lists the later results that a correction would wipe out (the matches the
 * old winner already played after this one). `input = null` clears the result.
 */
export function previewCorrection(
  state: BracketState,
  key: MatchKey,
  input: ResultInput | null
): Result<{ invalidates: MatchKey[] }> {
  const planned = plannedCorrection(state, key, input)
  if (!planned.ok) return planned
  return ok({ invalidates: planned.value.invalidated.map((r) => r.key) })
}

/**
 * Applies a correction. `confirmInvalidate` must list exactly the matches
 * `previewCorrection` reported, so a concurrent change can't slip through.
 * Invalidated results are returned so the caller can archive them.
 */
export function correctResult(
  state: BracketState,
  key: MatchKey,
  input: ResultInput | null,
  confirmInvalidate: readonly MatchKey[]
): Result<{ state: BracketState; invalidated: InvalidatedResult[] }> {
  const planned = plannedCorrection(state, key, input)
  if (!planned.ok) return planned
  const expected = new Set(planned.value.invalidated.map((r) => r.key))
  const confirmed = new Set(confirmInvalidate)
  const matches = expected.size === confirmed.size && [...expected].every((k) => confirmed.has(k))
  if (!matches) {
    return fail("STALE_CONFIRMATION", "The bracket changed since this correction was previewed. Review it again.", {
      expected: [...expected],
    })
  }
  return planned
}
