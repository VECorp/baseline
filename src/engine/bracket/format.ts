/**
 * A bracket format is a node graph plus a placement rule. Single elimination
 * is implemented; double elimination (W/L/GF nodes with loser sources) and
 * round robin (RR nodes with fixed entry sources) can be added as new
 * formats without changing BracketState or resolve().
 */
import {
  EngineError,
  type BracketFormatId,
  type BracketKind,
  type BracketState,
  type MatchNode,
  type PlacementResult,
  type Resolution,
} from "../types"
import { resolve } from "./resolve"
import { singleElimination } from "./single-elimination"

export interface FormatOptions {
  /** Add a 3rd-place match (when the format supports one). */
  thirdPlace: boolean
}

export interface BracketFormat {
  readonly id: BracketFormatId
  /** First-round slots needed for `entryCount` entries. */
  sizeFor(entryCount: number): number
  /** slotLabels(size)[slot] = the 1-based draw label seated in that slot. */
  slotLabels(size: number): number[]
  buildNodes(size: number, options: FormatOptions): MatchNode[]
  placements(state: BracketState, resolution: Resolution): PlacementResult
  roundLabel(bracket: BracketKind, round: number, size: number, entryCount?: number): string
}

const FORMATS: Partial<Record<BracketFormatId, BracketFormat>> = {
  single_elim: singleElimination,
}

export function getFormat(id: BracketFormatId): BracketFormat {
  const format = FORMATS[id]
  if (!format) throw new EngineError("UNSUPPORTED_FORMAT", `Bracket format "${id}" is not available yet`)
  return format
}

/** Standings so far (and whether the bracket is finished). */
export function computePlacements(state: BracketState, resolution: Resolution = resolve(state)): PlacementResult {
  return getFormat(state.format).placements(state, resolution)
}

export function roundLabel(state: BracketState, bracket: BracketKind, round: number): string {
  const entryCount = state.slots.filter(Boolean).length
  return getFormat(state.format).roundLabel(bracket, round, state.size, entryCount)
}

/** Whether this bracket was built with a 3rd-place match. */
export function hasThirdPlaceMatch(state: BracketState): boolean {
  return state.nodes.some((node) => node.bracket === "P3")
}
