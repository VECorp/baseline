import { describe, expect, it } from "vitest"
import { makeBracket, playMatch } from "../test-utils"
import { EngineError, matchKey, type BracketState, type MatchNode } from "../types"
import { orderNodes, resolve } from "./resolve"

describe("resolve", () => {
  it("advances byes automatically", () => {
    const state = makeBracket(3) // slots: e1, -, e2, e3
    const { byKey } = resolve(state)
    expect(byKey.get("W:1:0")).toMatchObject({ status: "bye", winner: "e1", loser: null })
    expect(byKey.get("W:1:1")).toMatchObject({ status: "ready", sides: ["e2", "e3"] })
    expect(byKey.get("W:2:0")).toMatchObject({ status: "pending", sides: ["e1", undefined] })
  })

  it("advances winners and sends semifinal losers to the 3rd-place match", () => {
    let state = makeBracket(4, { thirdPlace: true }) // e1 v e4, e2 v e3
    state = playMatch(state, "W:1:0", "e4")
    state = playMatch(state, "W:1:1", "e2")
    const { byKey } = resolve(state)
    expect(byKey.get("W:2:0")).toMatchObject({ status: "ready", sides: ["e4", "e2"] })
    expect(byKey.get("P3:2:0")).toMatchObject({ status: "ready", sides: ["e1", "e3"] })
  })

  it("reports results whose participants changed as conflicts", () => {
    let state = makeBracket(4)
    state = playMatch(state, "W:1:0", "e1")
    const swapped: BracketState = { ...state, slots: ["e2", "e4", "e1", "e3"] }
    const { conflicts, byKey } = resolve(swapped)
    expect(conflicts).toEqual([{ key: "W:1:0", reason: "participants_changed", result: state.results["W:1:0"] }])
    expect(byKey.get("W:1:0")?.status).toBe("ready")
  })

  it("reports results on matches that aren't ready as conflicts", () => {
    const state = makeBracket(4)
    const bogus: BracketState = {
      ...state,
      results: { "W:2:0": { winner: "e1", participants: ["e1", "e2"], type: "played" } },
    }
    expect(resolve(bogus).conflicts.map((c) => [c.key, c.reason])).toEqual([["W:2:0", "not_ready"]])
  })

  it("turns a withdrawn entrant's next match into a walkover", () => {
    let state = makeBracket(4)
    state = playMatch(state, "W:1:0", "e1")
    state = playMatch(state, "W:1:1", "e2")
    const withdrawn: BracketState = { ...state, withdrawn: ["e2"] }
    expect(resolve(withdrawn).byKey.get("W:2:0")).toMatchObject({
      status: "completed",
      winner: "e1",
      loser: "e2",
      walkover: true,
    })
  })

  it("lets nobody advance when the only entrant withdrew or both did", () => {
    const state = makeBracket(4)
    const both = resolve({ ...state, withdrawn: ["e1", "e4"] }).byKey.get("W:1:0")
    expect(both).toMatchObject({ status: "void", winner: null, loser: null })
    const byeState = makeBracket(3)
    const lone = resolve({ ...byeState, withdrawn: ["e1"] }).byKey.get("W:1:0")
    expect(lone).toMatchObject({ status: "void", winner: null, loser: "e1" })
  })

  it("orients recorded scores to the current sides", () => {
    let state = makeBracket(2)
    state = playMatch(state, "W:1:0", "e2") // score recorded as e1 1 - 2 e2
    const flipped = resolve({ ...state, slots: ["e2", "e1"] }).byKey.get("W:1:0")
    expect(flipped?.status).toBe("completed")
    expect(flipped?.score).toEqual({ mode: "series", a: 2, b: 1 })
  })

  it("rejects cycles and dangling sources", () => {
    const a: MatchNode = {
      key: "W:1:0",
      bracket: "W",
      round: 1,
      position: 0,
      sides: [
        { kind: "winner", from: "W:1:1" },
        { kind: "slot", slot: 0 },
      ],
    }
    const b: MatchNode = {
      key: "W:1:1",
      bracket: "W",
      round: 1,
      position: 1,
      sides: [
        { kind: "winner", from: "W:1:0" },
        { kind: "slot", slot: 1 },
      ],
    }
    expect(() => orderNodes([a, b])).toThrow(EngineError)
    expect(() => orderNodes([a])).toThrow(/unknown match/)
  })

  it("orders matches so feeders come first", () => {
    const keys = orderNodes(makeBracket(8, { thirdPlace: true }).nodes).map((n) => n.key)
    expect(keys.indexOf(matchKey("W", 2, 0))).toBeGreaterThan(keys.indexOf(matchKey("W", 1, 1)))
    expect(keys.indexOf("P3:3:0")).toBeGreaterThan(keys.indexOf("W:2:1"))
  })
})
