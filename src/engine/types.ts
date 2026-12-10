/**
 * Core types shared by the Baseline bracket & matchmaking engine.
 *
 * The engine is pure TypeScript: no framework, database or clock access.
 * Anything time-dependent takes an explicit `asOf`, anything random takes an
 * explicit seed, so every function is deterministic for a given input.
 */

export type EntryId = string
export type UserId = string

/**
 * Which part of a bracket a match belongs to.
 * W = main (winners) bracket, L = losers bracket, GF = grand final,
 * P3 = third-place match, RR = round robin.
 */
export type BracketKind = "W" | "L" | "GF" | "P3" | "RR"

/** `${bracket}:${round}:${position}`, e.g. `W:1:0` is the first match of round 1. */
export type MatchKey = `${BracketKind}:${number}:${number}`

export function matchKey(bracket: BracketKind, round: number, position: number): MatchKey {
  return `${bracket}:${round}:${position}`
}

export function parseMatchKey(key: MatchKey): { bracket: BracketKind; round: number; position: number } {
  const [bracket, round, position] = key.split(":")
  return { bracket: bracket as BracketKind, round: Number(round), position: Number(position) }
}

/** Where one side of a match comes from. */
export type SideSource =
  | { kind: "slot"; slot: number }
  | { kind: "winner"; from: MatchKey }
  | { kind: "loser"; from: MatchKey }
  | { kind: "entry"; entry: EntryId }

export interface MatchNode {
  key: MatchKey
  bracket: BracketKind
  round: number
  position: number
  sides: [SideSource, SideSource]
}

export type ResultType = "played" | "walkover" | "forfeit" | "dq"

/**
 * Games won in a best-of series (1-0 for a single game, 2-1 for a best of three),
 * oriented to the result's `participants` (a = participants[0]). `mode` tags the
 * stored JSON.
 */
export type Score = { mode: "series"; a: number; b: number }

export interface RecordedResult {
  winner: EntryId
  /** Who played, as [side A, side B] when the result was entered. */
  participants: [EntryId, EntryId]
  type: ResultType
  score?: Score
}

export type BracketFormatId = "single_elim" | "double_elim" | "round_robin"
export type DrawMode = "strict" | "tiered"

/**
 * Everything stored about one division's bracket. Who plays whom, byes,
 * readiness and placements are all derived from this by `resolve()`.
 */
export interface BracketState {
  format: BracketFormatId
  /** Whether a 3rd-place match was requested (kept even while the bracket is too small for one). */
  thirdPlace?: boolean
  /** Number of first-round slots (a power of two for elimination formats). */
  size: number
  nodes: MatchNode[]
  /** slots[i] = the entry seated in slot i, or null for an empty slot (a bye). */
  slots: (EntryId | null)[]
  /** Seed number (1 = top seed) per seated entry. */
  seeds: Record<EntryId, number>
  /** Entries that withdrew after playing; their next matches become walkovers. */
  withdrawn: EntryId[]
  results: Partial<Record<MatchKey, RecordedResult>>
}

/** EntryId = known entrant, null = nobody (an empty slot or bye), undefined = not decided yet. */
export type Side = EntryId | null | undefined

export type MatchStatus = "pending" | "ready" | "completed" | "bye" | "void"

export interface ResolvedMatch {
  key: MatchKey
  bracket: BracketKind
  round: number
  position: number
  sides: [Side, Side]
  status: MatchStatus
  /** undefined until decided; null when nobody advances (void). */
  winner: Side
  /** undefined until decided; null when there is no loser (bye, void). */
  loser: Side
  /** The recorded result, when the match was decided by one. */
  result?: RecordedResult
  /** Decided automatically because one side withdrew. */
  walkover: boolean
  /** The recorded score oriented to `sides` (score.a belongs to sides[0]). */
  score?: Score
}

export type ConflictReason = "participants_changed" | "not_ready" | "invalid_winner"

/** A stored result that no longer fits the bracket (after an edit or correction). */
export interface Conflict {
  key: MatchKey
  reason: ConflictReason
  result: RecordedResult
}

export interface Resolution {
  /** Matches in dependency order (a match comes after the matches feeding it). */
  matches: ResolvedMatch[]
  byKey: ReadonlyMap<MatchKey, ResolvedMatch>
  conflicts: Conflict[]
}

/**
 * Entrants who finish level occupy places `place .. place + entries.length - 1`.
 * While a round is still being played, its losers so far carry `span`: the
 * places the whole tie will cover once the round is done (so a quarterfinal
 * loser is T-5th straight away, not 5th).
 */
export interface PlacementGroup {
  place: number
  entries: EntryId[]
  span?: number
}

export interface PlacementResult {
  /** True once every match in the bracket is decided. */
  complete: boolean
  /** Groups whose finishing position is already known, best place first. */
  groups: PlacementGroup[]
}

export type EngineErrorCode =
  | "INVALID_INPUT"
  | "TOO_FEW_ENTRIES"
  | "DUPLICATE_ENTRY"
  | "UNKNOWN_ENTRY"
  | "UNKNOWN_MATCH"
  | "MATCH_NOT_READY"
  | "MATCH_ALREADY_DECIDED"
  | "MATCH_HAS_NO_RESULT"
  | "INVALID_WINNER"
  | "INVALID_SCORE"
  | "RESULT_CONFLICT"
  | "STALE_CONFIRMATION"
  | "HAS_RESULTS"
  | "SLOT_OUT_OF_RANGE"
  | "SLOT_OCCUPIED"
  | "NOT_SEATED"
  | "ALREADY_SEATED"
  | "TEAM_HAS_PLAYED"
  | "TEAM_EMPTY"
  | "UNSUPPORTED_FORMAT"
  | "CYCLE"

export class EngineError extends Error {
  readonly code: EngineErrorCode
  readonly details?: Record<string, unknown>

  constructor(code: EngineErrorCode, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = "EngineError"
    this.code = code
    this.details = details
  }
}

export interface Warning {
  code: string
  message: string
  details?: Record<string, unknown>
}

/** Outcome of an operation that can be refused for user-facing reasons. */
export type Result<T> = { ok: true; value: T; warnings: Warning[] } | { ok: false; error: EngineError }

export function ok<T>(value: T, warnings: Warning[] = []): Result<T> {
  return { ok: true, value, warnings }
}

export function fail<T>(code: EngineErrorCode, message: string, details?: Record<string, unknown>): Result<T> {
  return { ok: false, error: new EngineError(code, message, details) }
}
