import { describe, expect, it } from "vitest"
import { makeBracket, makeEntries, playMatch } from "../test-utils"
import type { BracketState } from "../types"
import { applyEdit } from "./edits"
import { resolve } from "./resolve"

const value = (result: ReturnType<typeof applyEdit>) => {
  if (!result.ok) throw result.error
  return result.value
}

describe("applyEdit before any results", () => {
  it("swaps two entries and reports the matches that changed", () => {
    const state = makeBracket(4) // e1 v e4, e2 v e3
    const { state: next, changed } = value(applyEdit(state, { op: "swap", a: "e4", b: "e3" }))
    expect(next.slots).toEqual(["e1", "e3", "e2", "e4"])
    expect(next.seeds).toEqual(state.seeds)
    expect(changed.sort()).toEqual(["W:1:0", "W:1:1"])
  })

  it("replaces a seated entry with an unseated one, which takes its seed", () => {
    const state = makeBracket(4)
    const { state: next } = value(applyEdit(state, { op: "swap", a: "e4", b: "new" }))
    expect(next.slots).toEqual(["e1", "new", "e2", "e3"])
    expect(next.seeds.new).toBe(4)
    expect(next.seeds.e4).toBeUndefined()
  })

  it("moves an entry into an empty slot, or swaps with an occupied one", () => {
    const state = makeBracket(3) // e1, -, e2, e3
    const moved = value(applyEdit(state, { op: "move", entry: "e3", toSlot: 1 })).state
    expect(moved.slots).toEqual(["e1", "e3", "e2", null])
    const swapped = value(applyEdit(state, { op: "move", entry: "e3", toSlot: 0 })).state
    expect(swapped.slots).toEqual(["e3", null, "e2", "e1"])
    expect(applyEdit(state, { op: "move", entry: "e3", toSlot: 9 })).toMatchObject({
      ok: false,
      error: { code: "SLOT_OUT_OF_RANGE" },
    })
  })

  it("changes seed labels, or re-seats strictly by seed", () => {
    const state = makeBracket(4)
    const relabelled = value(applyEdit(state, { op: "setSeeds", order: ["e4", "e3", "e2", "e1"], reseat: false })).state
    expect(relabelled.slots).toEqual(state.slots)
    expect(relabelled.seeds.e4).toBe(1)
    const reseated = value(applyEdit(state, { op: "setSeeds", order: ["e4", "e3", "e2", "e1"], reseat: true })).state
    expect(reseated.slots).toEqual(["e4", "e1", "e3", "e2"])
    expect(applyEdit(state, { op: "setSeeds", order: ["e1", "e2"], reseat: false })).toMatchObject({
      ok: false,
      error: { code: "INVALID_INPUT" },
    })
  })

  it("adds an entry against the lowest seed that has a bye", () => {
    const state = makeBracket(5) // P=8, byes for seeds 1-3
    const { state: next, changed } = value(applyEdit(state, { op: "add", entry: "new" }))
    const match = resolve(next).matches.find((m) => m.sides.includes("new"))!
    expect(match.sides).toContain("e3")
    expect(next.seeds.new).toBe(6)
    expect(changed).toContain(match.key)
  })

  it("grows a full bracket when adding", () => {
    const { state: next, warnings } = (() => {
      const result = applyEdit(makeBracket(4), { op: "add", entry: "new" })
      if (!result.ok) throw result.error
      return { ...result.value, warnings: result.warnings }
    })()
    expect(next.size).toBe(8)
    expect(next.seeds.new).toBe(5)
    expect(warnings.map((w) => w.code)).toContain("BRACKET_GREW")
  })

  it("keeps a requested 3rd-place match when a 2-entry bracket grows", () => {
    const { state: next } = value(applyEdit(makeBracket(2, { thirdPlace: true }), { op: "add", entry: "new" }))
    expect(next.size).toBe(4)
    expect(next.nodes.some((n) => n.bracket === "P3")).toBe(true)
  })

  it("removes an unplayed entry: its opponent gets a bye and seeds close up", () => {
    const state = makeBracket(4)
    const { state: next, warnings } = (() => {
      const result = applyEdit(state, { op: "remove", entry: "e2" })
      if (!result.ok) throw result.error
      return { ...result.value, warnings: result.warnings }
    })()
    expect(next.slots).toEqual(["e1", "e4", null, "e3"])
    expect(next.seeds).toEqual({ e1: 1, e3: 2, e4: 3 })
    expect(resolve(next).byKey.get("W:1:1")).toMatchObject({ status: "bye", winner: "e3" })
    expect(warnings.map((w) => w.code)).not.toContain("EMPTY_MATCH")
  })

  it("warns about empty matches and oversized brackets", () => {
    let state = makeBracket(4)
    state = value(applyEdit(state, { op: "remove", entry: "e1" })).state
    const result = applyEdit(state, { op: "remove", entry: "e4" })
    expect(result.ok && result.warnings.map((w) => w.code)).toEqual(["EMPTY_MATCH", "BRACKET_CAN_SHRINK"])
  })

  it("regenerates from scratch", () => {
    const state = makeBracket(4)
    const next = value(
      applyEdit(state, {
        op: "regenerate",
        entries: makeEntries(6),
        options: { thirdPlace: true, draw: "strict", rngSeed: 2 },
      })
    ).state
    expect(next.size).toBe(8)
    expect(next.nodes.some((n) => n.bracket === "P3")).toBe(true)
  })
})

describe("applyEdit with results", () => {
  const started = (): BracketState => playMatch(makeBracket(8), "W:1:0", "e1") // e1 beat e8

  it("refuses edits that would contradict a recorded result", () => {
    const result = applyEdit(started(), { op: "swap", a: "e1", b: "e2" })
    expect(result).toMatchObject({ ok: false, error: { code: "RESULT_CONFLICT", details: { matches: ["W:1:0"] } } })
  })

  it("allows edits that only touch unplayed matches", () => {
    const { state } = value(applyEdit(started(), { op: "swap", a: "e2", b: "e3" }))
    expect(state.results["W:1:0"]).toBeDefined()
  })

  it("lets an entry that advanced on a bye move until its next match is played", () => {
    let state = makeBracket(6) // byes for e1 and e2
    expect(applyEdit(state, { op: "swap", a: "e1", b: "e3" }).ok).toBe(true)
    state = playMatch(state, "W:1:1", "e4") // e4 v e5
    state = playMatch(state, "W:2:0", "e1") // e1 (bye) v e4
    expect(applyEdit(state, { op: "swap", a: "e1", b: "e3" })).toMatchObject({
      ok: false,
      error: { code: "RESULT_CONFLICT" },
    })
  })

  it("withdraws an entry that has played instead of unseating it", () => {
    const { state, warnings } = (() => {
      const result = applyEdit(started(), { op: "remove", entry: "e1" })
      if (!result.ok) throw result.error
      return { ...result.value, warnings: result.warnings }
    })()
    expect(state.withdrawn).toEqual(["e1"])
    expect(warnings.map((w) => w.code)).toContain("WITHDRAWN")
    const next = playMatch(state, "W:1:1", "e4")
    expect(resolve(next).byKey.get("W:2:0")).toMatchObject({ status: "completed", winner: "e4", walkover: true })

    const reinstated = applyEdit(state, { op: "reinstate", entry: "e1" })
    expect(reinstated.ok).toBe(true)
  })

  it("refuses to reinstate when the walkover was already followed by results", () => {
    let state = value(applyEdit(started(), { op: "remove", entry: "e1" })).state
    state = playMatch(state, "W:1:1", "e4")
    state = playMatch(state, "W:1:2", "e2")
    state = playMatch(state, "W:1:3", "e3")
    state = playMatch(state, "W:2:1", "e2")
    state = playMatch(state, "W:3:0", "e4") // e4 reached the final through the walkover
    expect(applyEdit(state, { op: "reinstate", entry: "e1" })).toMatchObject({
      ok: false,
      error: { code: "RESULT_CONFLICT" },
    })
  })

  it("refuses to re-seat, grow or regenerate once results exist", () => {
    const state = started()
    const order = Object.keys(state.seeds).sort((a, b) => state.seeds[a] - state.seeds[b])
    expect(applyEdit(state, { op: "setSeeds", order, reseat: true })).toMatchObject({
      ok: false,
      error: { code: "HAS_RESULTS" },
    })
    expect(
      applyEdit(state, {
        op: "regenerate",
        entries: makeEntries(8),
        options: { thirdPlace: false, draw: "strict", rngSeed: 1 },
      })
    ).toMatchObject({ ok: false, error: { code: "HAS_RESULTS" } })
    const full = playMatch(makeBracket(4), "W:1:0", "e1")
    expect(applyEdit(full, { op: "add", entry: "new" })).toMatchObject({ ok: false, error: { code: "HAS_RESULTS" } })
  })

  it("skips empty slots whose bye-holder already played on", () => {
    let state = makeBracket(6) // byes: e1 (slot 1 empty), e2 (slot 5 empty)
    // The preferred slot faces e2 (the lowest seed with a bye), but e2 already played on.
    state = playMatch(state, "W:1:3", "e3")
    state = playMatch(state, "W:2:1", "e2")
    const { state: next } = value(applyEdit(state, { op: "add", entry: "new" }))
    const match = resolve(next).matches.find((m) => m.sides.includes("new"))!
    expect(match.sides).toContain("e1")
  })
})
