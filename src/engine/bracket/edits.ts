/**
 * Admin edits to a bracket.
 *
 * One rule covers every edit: apply it to a copy, run resolve(), and refuse
 * it if any recorded result would no longer fit. Before any results exist
 * everything is allowed; once matches are played, only edits that touch
 * unplayed matches go through.
 */
import {
  fail,
  ok,
  type BracketState,
  type EntryId,
  type MatchKey,
  type Resolution,
  type Result,
  type Warning,
} from "../types"
import { getFormat, hasThirdPlaceMatch } from "./format"
import { generateBracket, type EntryInput, type GenerateOptions } from "./generate"
import { entriesWithResults, hasAnyResult, isDecided, resolve } from "./resolve"

export type BracketEdit =
  /** Swap two seated entries, or replace a seated entry with an unseated one. */
  | { op: "swap"; a: EntryId; b: EntryId }
  /** Move an entry into a slot; an occupied slot means a swap. */
  | { op: "move"; entry: EntryId; toSlot: number }
  /** New seed order (all seated entries, best first). `reseat` re-draws slots strictly by seed. */
  | { op: "setSeeds"; order: EntryId[]; reseat: boolean }
  /** Seat a new entry in an empty slot (default: the one facing the lowest seed with a bye). */
  | { op: "add"; entry: EntryId; slot?: number }
  /** Unplayed: unseat (opponent gets a bye). Already played: withdraw (next match is a walkover). */
  | { op: "remove"; entry: EntryId }
  /** Undo a withdrawal. */
  | { op: "reinstate"; entry: EntryId }
  /** Rebuild from scratch with a new draw. Only before any results. */
  | { op: "regenerate"; entries: EntryInput[]; options: GenerateOptions }

export interface EditOutcome {
  state: BracketState
  /** Matches whose entrants changed (e.g. to notify players of a new opponent). */
  changed: MatchKey[]
}

const slotOf = (state: BracketState, entry: EntryId) => state.slots.indexOf(entry)
const seatedCount = (state: BracketState) => state.slots.filter(Boolean).length
const nextSeed = (state: BracketState) => Math.max(0, ...Object.values(state.seeds)) + 1

/** The slot paired with `slot` in its first-round match, if that side is also a slot. */
function siblingSlot(state: BracketState, slot: number): number | null {
  for (const node of state.nodes) {
    const [a, b] = node.sides
    if (a.kind === "slot" && a.slot === slot) return b.kind === "slot" ? b.slot : null
    if (b.kind === "slot" && b.slot === slot) return a.kind === "slot" ? a.slot : null
  }
  return null
}

/** Re-draws every slot strictly by seed, shrinking or growing the bracket to fit. */
function reseat(state: BracketState, seeds: Record<EntryId, number>): BracketState {
  const format = getFormat(state.format)
  const ordered = Object.keys(seeds).sort((a, b) => seeds[a] - seeds[b] || (a < b ? -1 : 1))
  const size = format.sizeFor(ordered.length)
  const normalized: Record<EntryId, number> = {}
  ordered.forEach((entry, i) => {
    normalized[entry] = i + 1
  })
  const slots = format.slotLabels(size).map((label) => ordered[label - 1] ?? null)
  return {
    ...state,
    size,
    nodes: format.buildNodes(size, { thirdPlace: state.thirdPlace ?? hasThirdPlaceMatch(state) }),
    slots,
    seeds: normalized,
    withdrawn: [],
    results: {},
  }
}

function sidesChanged(before: Resolution, after: Resolution): MatchKey[] {
  const changed: MatchKey[] = []
  for (const match of after.matches) {
    const old = before.byKey.get(match.key)
    if (!old || old.sides[0] !== match.sides[0] || old.sides[1] !== match.sides[1]) changed.push(match.key)
  }
  for (const match of before.matches) {
    if (!after.byKey.has(match.key)) changed.push(match.key)
  }
  return changed
}

function structuralWarnings(state: BracketState, resolution: Resolution): Warning[] {
  const warnings: Warning[] = []
  const empty = resolution.matches.filter(
    (m) => m.round === 1 && m.status === "void" && m.sides[0] === null && m.sides[1] === null
  )
  if (empty.length > 0) {
    warnings.push({
      code: "EMPTY_MATCH",
      message: "Some first-round matches have nobody in them. Consider re-seating the bracket.",
      details: { matches: empty.map((m) => m.key) },
    })
  }
  const seated = seatedCount(state)
  if (seated >= 2 && state.format === "single_elim" && seated <= state.size / 2) {
    warnings.push({
      code: "BRACKET_CAN_SHRINK",
      message: "The bracket is bigger than it needs to be. Re-seating would shrink it.",
    })
  }
  return warnings
}

function finish(before: BracketState, after: BracketState, warnings: Warning[] = []): Result<EditOutcome> {
  const resolution = resolve(after)
  if (resolution.conflicts.length > 0) {
    const keys = resolution.conflicts.map((c) => c.key)
    return fail("RESULT_CONFLICT", `That change conflicts with results already entered (${keys.join(", ")}).`, {
      matches: keys,
    })
  }
  return ok({ state: after, changed: sidesChanged(resolve(before), resolution) }, [
    ...warnings,
    ...structuralWarnings(after, resolution),
  ])
}

function swap(state: BracketState, a: EntryId, b: EntryId): Result<EditOutcome> {
  if (a === b) return fail("INVALID_INPUT", "Pick two different entries to swap")
  const slotA = slotOf(state, a)
  const slotB = slotOf(state, b)
  if (slotA < 0 && slotB < 0) return fail("NOT_SEATED", "Neither entry is in the bracket")

  const slots = [...state.slots]
  const seeds = { ...state.seeds }
  if (slotA >= 0 && slotB >= 0) {
    slots[slotA] = b
    slots[slotB] = a
  } else {
    // Replace the seated entry with the unseated one, which takes over its seed.
    const [seated, incoming, slot] = slotA >= 0 ? [a, b, slotA] : [b, a, slotB]
    slots[slot] = incoming
    seeds[incoming] = seeds[seated]
    delete seeds[seated]
  }
  return finish(state, { ...state, slots, seeds })
}

function move(state: BracketState, entry: EntryId, toSlot: number): Result<EditOutcome> {
  if (!Number.isInteger(toSlot) || toSlot < 0 || toSlot >= state.size) {
    return fail("SLOT_OUT_OF_RANGE", `Slot ${toSlot} doesn't exist`)
  }
  const occupant = state.slots[toSlot]
  if (occupant === entry) return ok({ state, changed: [] })
  if (occupant) return swap(state, entry, occupant)

  const slots = [...state.slots]
  const seeds = { ...state.seeds }
  const from = slotOf(state, entry)
  if (from >= 0) slots[from] = null
  else seeds[entry] = nextSeed(state)
  slots[toSlot] = entry
  return finish(state, { ...state, slots, seeds })
}

function setSeeds(state: BracketState, order: EntryId[], reseatSlots: boolean): Result<EditOutcome> {
  const seated = state.slots.filter((e): e is EntryId => Boolean(e))
  const unique = new Set(order)
  if (unique.size !== order.length || order.length !== seated.length || seated.some((e) => !unique.has(e))) {
    return fail("INVALID_INPUT", "The seed order must list every seated entry exactly once")
  }
  const seeds: Record<EntryId, number> = {}
  order.forEach((entry, i) => {
    seeds[entry] = i + 1
  })
  if (reseatSlots) {
    if (hasAnyResult(state)) return fail("HAS_RESULTS", "Can't re-seat the bracket after results are entered")
    return finish(state, reseat(state, seeds))
  }
  if (resolve(state).matches.every(isDecided)) return fail("HAS_RESULTS", "The bracket is finished")
  return finish(state, { ...state, seeds })
}

function add(state: BracketState, entry: EntryId, slot?: number): Result<EditOutcome> {
  if (slotOf(state, entry) >= 0) return fail("ALREADY_SEATED", "That entry is already in the bracket")

  if (slot !== undefined) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= state.size)
      return fail("SLOT_OUT_OF_RANGE", `Slot ${slot} doesn't exist`)
    if (state.slots[slot]) return fail("SLOT_OCCUPIED", "That slot is taken")
    return move(state, entry, slot)
  }

  const empty = state.slots.flatMap((e, i) => (e ? [] : [i]))
  if (empty.length === 0) {
    // Full bracket: grow it, which re-draws every slot.
    if (hasAnyResult(state)) {
      return fail("HAS_RESULTS", "The bracket is full and can't grow after results are entered")
    }
    return finish(state, reseat(state, { ...state.seeds, [entry]: nextSeed(state) }), [
      {
        code: "BRACKET_GREW",
        message: `The bracket grew to ${getFormat(state.format).sizeFor(seatedCount(state) + 1)} slots and was re-seated`,
      },
    ])
  }

  // Prefer the empty slot facing the lowest seed that currently has a bye,
  // skipping slots that would clash with results already entered.
  const opponentSeed = (slotIndex: number) => {
    const sibling = siblingSlot(state, slotIndex)
    const opponent = sibling === null ? null : state.slots[sibling]
    return opponent ? (state.seeds[opponent] ?? 0) : -1
  }
  const candidates = [...empty].sort((x, y) => opponentSeed(y) - opponentSeed(x) || x - y)
  let firstFailure: Result<EditOutcome> | null = null
  for (const candidate of candidates) {
    const attempt = move(state, entry, candidate)
    if (attempt.ok) return attempt
    firstFailure ??= attempt
  }
  return firstFailure!
}

function remove(state: BracketState, entry: EntryId): Result<EditOutcome> {
  const slot = slotOf(state, entry)
  if (slot < 0) return fail("NOT_SEATED", "That entry isn't in the bracket")

  if (entriesWithResults(state).has(entry)) {
    if (state.withdrawn.includes(entry)) return ok({ state, changed: [] })
    return finish(state, { ...state, withdrawn: [...state.withdrawn, entry] }, [
      {
        code: "WITHDRAWN",
        message: "This entry has already played, so it was withdrawn instead: its next match is a walkover.",
      },
    ])
  }

  const removedSeed = state.seeds[entry]
  const slots = [...state.slots]
  slots[slot] = null
  const seeds: Record<EntryId, number> = {}
  for (const [id, seed] of Object.entries(state.seeds)) {
    if (id === entry) continue
    seeds[id] = removedSeed !== undefined && seed > removedSeed ? seed - 1 : seed
  }
  return finish(state, { ...state, slots, seeds })
}

export function applyEdit(state: BracketState, edit: BracketEdit): Result<EditOutcome> {
  switch (edit.op) {
    case "swap":
      return swap(state, edit.a, edit.b)
    case "move":
      return move(state, edit.entry, edit.toSlot)
    case "setSeeds":
      return setSeeds(state, edit.order, edit.reseat)
    case "add":
      return add(state, edit.entry, edit.slot)
    case "remove":
      return remove(state, edit.entry)
    case "reinstate": {
      if (!state.withdrawn.includes(edit.entry)) return fail("INVALID_INPUT", "That entry isn't withdrawn")
      return finish(state, { ...state, withdrawn: state.withdrawn.filter((e) => e !== edit.entry) })
    }
    case "regenerate": {
      if (hasAnyResult(state)) return fail("HAS_RESULTS", "Can't regenerate a bracket that has results")
      const generated = generateBracket(edit.entries, edit.options)
      if (!generated.ok) return generated
      return finish(state, generated.value, generated.warnings)
    }
  }
}
