import { describe, expect, it } from "vitest"
import { makeBracket, playAll, playMatch } from "../test-utils"
import type { BracketState } from "../types"
import { correctResult, previewCorrection, recordResult } from "./results"
import { resolve } from "./resolve"

/** 8 entries, everything played by favourites, with a 3rd-place match. */
const finished = () => playAll(makeBracket(8, { thirdPlace: true }))

describe("recordResult", () => {
  it("refuses matches that aren't ready", () => {
    const state = makeBracket(3)
    expect(recordResult(state, "W:2:0", { winner: "e1" })).toMatchObject({
      ok: false,
      error: { code: "MATCH_NOT_READY" },
    })
    expect(recordResult(state, "W:1:0", { winner: "e1" })).toMatchObject({
      ok: false,
      error: { code: "MATCH_NOT_READY" },
    })
    expect(recordResult(state, "W:9:0", { winner: "e1" })).toMatchObject({
      ok: false,
      error: { code: "UNKNOWN_MATCH" },
    })
  })

  it("refuses a second result for the same match", () => {
    const state = playMatch(makeBracket(2), "W:1:0", "e1")
    expect(recordResult(state, "W:1:0", { winner: "e2", score: { mode: "series", a: 1, b: 2 } })).toMatchObject({
      ok: false,
      error: { code: "MATCH_ALREADY_DECIDED" },
    })
  })

  it("checks the winner and the score", () => {
    const state = makeBracket(2)
    expect(recordResult(state, "W:1:0", { winner: "e9" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_WINNER" },
    })
    expect(recordResult(state, "W:1:0", { winner: "e1", score: { mode: "series", a: 0, b: 2 } })).toMatchObject({
      ok: false,
      error: { code: "INVALID_SCORE" },
    })
    expect(recordResult(state, "W:1:0", { winner: "e1" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_SCORE" },
    })
    expect(recordResult(state, "W:1:0", { winner: "e2", type: "walkover" }).ok).toBe(true)
  })

  it("records participants in side order", () => {
    const result = recordResult(makeBracket(2), "W:1:0", { winner: "e2", score: { mode: "series", a: 1, b: 3 } })
    expect(result.ok && result.value.results["W:1:0"]).toEqual({
      winner: "e2",
      participants: ["e1", "e2"],
      type: "played",
      score: { mode: "series", a: 1, b: 3 },
    })
  })
})

describe("corrections", () => {
  it("a score-only correction invalidates nothing", () => {
    const state = finished()
    const input = { winner: "e1", score: { mode: "series" as const, a: 3, b: 0 } }
    expect(previewCorrection(state, "W:1:0", input)).toEqual({
      ok: true,
      value: { invalidates: [] },
      warnings: [],
    })
    const corrected = correctResult(state, "W:1:0", input, [])
    expect(corrected.ok && corrected.value.state.results["W:1:0"]?.score).toEqual({ mode: "series", a: 3, b: 0 })
  })

  it("flipping a round-1 result while round 2 is unplayed just changes the entrant", () => {
    let state = makeBracket(8)
    state = playMatch(state, "W:1:0", "e1")
    state = playMatch(state, "W:1:1", "e4")
    const input = { winner: "e8", score: { mode: "series" as const, a: 0, b: 2 } }
    expect(previewCorrection(state, "W:1:0", input)).toMatchObject({ ok: true, value: { invalidates: [] } })
    const corrected = correctResult(state, "W:1:0", input, [])
    expect(corrected.ok && resolve(corrected.value.state).byKey.get("W:2:0")?.sides).toEqual(["e8", "e4"])
  })

  it("flipping a semifinal invalidates exactly the final and the 3rd-place match", () => {
    const state = finished()
    const input = { winner: "e4", score: { mode: "series" as const, a: 0, b: 2 } } // W:2:0 was e1 v e4
    const preview = previewCorrection(state, "W:2:0", input)
    expect(preview.ok && [...preview.value.invalidates].sort()).toEqual(["P3:3:0", "W:3:0"])
    const corrected = correctResult(state, "W:2:0", input, ["W:3:0", "P3:3:0"])
    expect(corrected.ok).toBe(true)
    if (!corrected.ok) return
    expect(corrected.value.invalidated.map((r) => r.key).sort()).toEqual(["P3:3:0", "W:3:0"])
    const { byKey } = resolve(corrected.value.state)
    expect(byKey.get("W:3:0")).toMatchObject({ status: "ready", sides: ["e4", "e2"] })
    expect(byKey.get("P3:3:0")).toMatchObject({ status: "ready", sides: ["e1", "e3"] })
  })

  it("cascades three rounds deep", () => {
    const state = finished()
    // W:1:1 was e4 v e5 (e4 won, then lost the semifinal, then played the 3rd-place match).
    const preview = previewCorrection(state, "W:1:1", { winner: "e5", score: { mode: "series", a: 1, b: 2 } })
    expect(preview.ok && [...preview.value.invalidates].sort()).toEqual(["P3:3:0", "W:2:0", "W:3:0"])
  })

  it("can clear a result", () => {
    const state = finished()
    const preview = previewCorrection(state, "W:3:0", null)
    expect(preview).toMatchObject({ ok: true, value: { invalidates: [] } })
    const cleared = correctResult(state, "W:3:0", null, [])
    expect(cleared.ok && resolve(cleared.value.state).byKey.get("W:3:0")?.status).toBe("ready")
  })

  it("rejects a confirmation that doesn't match the preview", () => {
    const state = finished()
    const input = { winner: "e4", score: { mode: "series" as const, a: 0, b: 2 } }
    expect(correctResult(state, "W:2:0", input, ["W:3:0"])).toMatchObject({
      ok: false,
      error: { code: "STALE_CONFIRMATION" },
    })
  })

  it("refuses to correct a match without a result", () => {
    const state: BracketState = makeBracket(2)
    expect(previewCorrection(state, "W:1:0", null)).toMatchObject({
      ok: false,
      error: { code: "MATCH_HAS_NO_RESULT" },
    })
  })
})
