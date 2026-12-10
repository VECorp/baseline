/** Builds a fresh bracket from ranked entries. */
import { tieBreakKey } from "../random"
import {
  fail,
  ok,
  type BracketFormatId,
  type BracketState,
  type DrawMode,
  type EntryId,
  type Result,
  type Warning,
} from "../types"
import { getFormat } from "./format"
import { drawLabels } from "./seeding"

export interface EntryInput {
  id: EntryId
  /** Seeding strength (higher is stronger). */
  strength: number
}

export interface GenerateOptions {
  format?: BracketFormatId
  thirdPlace: boolean
  draw: DrawMode
  /** Seeds the tiered draw and strength tie-breaks; store it with the division. */
  rngSeed: number
}

/** Entries ranked strongest first; equal strengths are ordered by a seed-dependent hash. */
export function rankEntries(entries: readonly EntryInput[], rngSeed: number): EntryInput[] {
  return [...entries].sort(
    (a, b) =>
      b.strength - a.strength ||
      tieBreakKey(rngSeed, a.id) - tieBreakKey(rngSeed, b.id) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  )
}

/**
 * Seeds entries by strength (1 = strongest), draws them into slots and builds
 * the match graph. Byes fall to the top seeds; seeds 1 and 2 land in opposite
 * halves.
 */
export function generateBracket(entries: readonly EntryInput[], options: GenerateOptions): Result<BracketState> {
  const formatId = options.format ?? "single_elim"
  if (entries.length < 2) return fail("TOO_FEW_ENTRIES", "A bracket needs at least 2 entries")
  const ids = new Set(entries.map((e) => e.id))
  if (ids.size !== entries.length) return fail("DUPLICATE_ENTRY", "Each entry can only appear once")
  if (entries.some((e) => !Number.isFinite(e.strength))) {
    return fail("INVALID_INPUT", "Every entry needs a finite strength")
  }

  let format
  try {
    format = getFormat(formatId)
  } catch (error) {
    return fail("UNSUPPORTED_FORMAT", (error as Error).message)
  }

  const ranked = rankEntries(entries, options.rngSeed)
  const size = format.sizeFor(ranked.length)
  const labels = drawLabels(ranked.length, size, options.draw, options.rngSeed)
  const entryByLabel = new Map<number, EntryId>()
  const seeds: Record<EntryId, number> = {}
  ranked.forEach((entry, i) => {
    seeds[entry.id] = i + 1
    entryByLabel.set(labels[i], entry.id)
  })
  const slots = format.slotLabels(size).map((label) => entryByLabel.get(label) ?? null)

  const warnings: Warning[] = []
  if (options.thirdPlace && size < 4) {
    warnings.push({ code: "NO_THIRD_PLACE_MATCH", message: "A 3rd-place match needs at least two semifinals" })
  }

  return ok(
    {
      format: formatId,
      thirdPlace: options.thirdPlace,
      size,
      nodes: format.buildNodes(size, { thirdPlace: options.thirdPlace }),
      slots,
      seeds,
      withdrawn: [],
      results: {},
    },
    warnings
  )
}
