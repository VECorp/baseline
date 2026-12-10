import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { makeBracket, makeEntries, playAll, playMatch } from "../test-utils"
import { matchKey, type EntryId } from "../types"
import { computePlacements, roundLabel } from "./format"
import { generateBracket, rankEntries } from "./generate"
import { resolve } from "./resolve"
import { bracketSizeFor } from "./seeding"

describe("generateBracket", () => {
  it("seats every entry once, seeds them 1..N and gives byes to the top seeds", () => {
    for (let count = 2; count <= 64; count++) {
      const state = makeBracket(count)
      const size = bracketSizeFor(count)
      const byes = size - count
      expect(state.size).toBe(size)
      const seated = state.slots.filter((e): e is EntryId => e !== null)
      expect(new Set(seated).size).toBe(count)
      expect(Object.values(state.seeds).sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i + 1))

      const firstRound = resolve(state).matches.filter((m) => m.bracket === "W" && m.round === 1)
      const byeMatches = firstRound.filter((m) => m.status === "bye")
      expect(byeMatches).toHaveLength(byes)
      expect(firstRound.some((m) => m.status === "void")).toBe(false)
      const byeSeeds = byeMatches.map((m) => state.seeds[m.winner as EntryId]).sort((a, b) => a - b)
      expect(byeSeeds).toEqual(Array.from({ length: byes }, (_, i) => i + 1))
    }
  })

  it("puts seeds 1 and 2 in opposite halves in both draw modes", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 64 }), fc.integer({ min: 0, max: 10_000 }), (count, rngSeed) => {
        for (const draw of ["strict", "tiered"] as const) {
          const state = makeBracket(count, { draw, rngSeed })
          const half = (seed: number) => {
            const entry = Object.keys(state.seeds).find((id) => state.seeds[id] === seed)!
            return Math.floor(state.slots.indexOf(entry) / (state.size / 2))
          }
          expect(half(1)).not.toBe(half(2))
        }
      }),
      { numRuns: 60 }
    )
  })

  it("validates input", () => {
    const options = { thirdPlace: false, draw: "strict" as const, rngSeed: 1 }
    expect(generateBracket(makeEntries(1), options)).toMatchObject({ ok: false, error: { code: "TOO_FEW_ENTRIES" } })
    expect(
      generateBracket(
        [
          { id: "a", strength: 1 },
          { id: "a", strength: 2 },
        ],
        options
      )
    ).toMatchObject({
      ok: false,
      error: { code: "DUPLICATE_ENTRY" },
    })
    expect(
      generateBracket(
        [
          { id: "a", strength: NaN },
          { id: "b", strength: 2 },
        ],
        options
      )
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_INPUT" },
    })
    expect(generateBracket(makeEntries(4), { ...options, format: "round_robin" })).toMatchObject({
      ok: false,
      error: { code: "UNSUPPORTED_FORMAT" },
    })
  })

  it("breaks strength ties deterministically", () => {
    const tied = [
      { id: "x", strength: 5 },
      { id: "y", strength: 5 },
      { id: "z", strength: 5 },
    ]
    expect(rankEntries(tied, 9)).toEqual(rankEntries([...tied].reverse(), 9))
  })

  it("adds a 3rd-place match only when there are two semifinals", () => {
    const two = generateBracket(makeEntries(2), { thirdPlace: true, draw: "strict", rngSeed: 1 })
    expect(two.ok && two.value.nodes.some((n) => n.bracket === "P3")).toBe(false)
    expect(two.ok && two.warnings.map((w) => w.code)).toEqual(["NO_THIRD_PLACE_MATCH"])
    const three = makeBracket(3, { thirdPlace: true })
    expect(three.nodes.find((n) => n.bracket === "P3")?.key).toBe("P3:2:0")
  })

  it("labels rounds for humans", () => {
    const state = makeBracket(32)
    expect([1, 2, 3, 4, 5].map((r) => roundLabel(state, "W", r))).toEqual([
      "Round of 32",
      "Round of 16",
      "Quarterfinals",
      "Semifinals",
      "Final",
    ])
    expect(roundLabel(makeBracket(20), "W", 1)).toBe("Round 1")
    expect(roundLabel(makeBracket(6), "W", 1)).toBe("Quarterfinals")
    expect(roundLabel(makeBracket(4, { thirdPlace: true }), "P3", 2)).toBe("3rd place")
  })
})

describe("placements", () => {
  it("8 entries without a 3rd-place match: 1, 2, T-3rd, T-5th", () => {
    const done = playAll(makeBracket(8))
    const { complete, groups } = computePlacements(done)
    expect(complete).toBe(true)
    expect(groups).toEqual([
      { place: 1, entries: ["e1"] },
      { place: 2, entries: ["e2"] },
      { place: 3, entries: ["e3", "e4"] },
      { place: 5, entries: ["e5", "e6", "e7", "e8"] },
    ])
  })

  it("8 entries with a 3rd-place match: 1, 2, 3, 4, T-5th", () => {
    const done = playAll(makeBracket(8, { thirdPlace: true }))
    expect(computePlacements(done).groups).toEqual([
      { place: 1, entries: ["e1"] },
      { place: 2, entries: ["e2"] },
      { place: 3, entries: ["e3"] },
      { place: 4, entries: ["e4"] },
      { place: 5, entries: ["e5", "e6", "e7", "e8"] },
    ])
  })

  it("numbers ties by entrants actually present (6 entrants: round-1 losers are T-5th)", () => {
    const groups = computePlacements(playAll(makeBracket(6))).groups
    expect(groups.at(-1)).toEqual({ place: 5, entries: ["e5", "e6"] })
  })

  it("3 entrants with a 3rd-place match: the lone semifinal loser takes 3rd by bye", () => {
    const done = playAll(makeBracket(3, { thirdPlace: true }))
    const resolution = resolve(done)
    expect(resolution.byKey.get("P3:2:0")?.status).toBe("bye")
    expect(computePlacements(done).groups).toEqual([
      { place: 1, entries: ["e1"] },
      { place: 2, entries: ["e2"] },
      { place: 3, entries: ["e3"] },
    ])
  })

  it("reports standings so far while the bracket is running", () => {
    let state = makeBracket(8)
    for (let p = 0; p < 4; p++) {
      const match = resolve(state).byKey.get(matchKey("W", 1, p))!
      state = playMatch(state, match.key, match.sides[0] as EntryId)
    }
    const { complete, groups } = computePlacements(state)
    expect(complete).toBe(false)
    expect(groups).toEqual([{ place: 5, entries: ["e5", "e6", "e7", "e8"] }])
  })

  it("places a loser as soon as they're out, spanning the whole round's tie", () => {
    const state = makeBracket(8)
    const match = resolve(state).byKey.get(matchKey("W", 1, 0))!
    const loser = match.sides[1] as EntryId
    const { complete, groups } = computePlacements(playMatch(state, match.key, match.sides[0] as EntryId))
    expect(complete).toBe(false)
    expect(groups).toEqual([{ place: 5, entries: [loser], span: 4 }])
  })

  it("only counts real matches in a partly played round (byes have no loser)", () => {
    // 6 entrants: two first-round byes, two real matches; one played.
    const state = makeBracket(6)
    const real = resolve(state).matches.find((m) => m.round === 1 && m.status === "ready")!
    const { groups } = computePlacements(playMatch(state, real.key, real.sides[0] as EntryId))
    expect(groups).toEqual([{ place: 5, entries: [real.sides[1]], span: 2 }])
  })

  it("covers places 1..N exactly once when complete", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 32 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 1000 }),
        (count, thirdPlace, seed) => {
          let flip = seed
          const done = playAll(makeBracket(count, { thirdPlace }), (match) => {
            flip = (flip * 1103515245 + 12345) % 2147483648
            return match.sides[flip % 2] as EntryId
          })
          const { complete, groups } = computePlacements(done)
          expect(complete).toBe(true)
          const placed = groups.flatMap((g) => g.entries)
          expect(new Set(placed).size).toBe(count)
          let expectedPlace = 1
          for (const group of groups) {
            expect(group.place).toBe(expectedPlace)
            expectedPlace += group.entries.length
          }
          expect(expectedPlace).toBe(count + 1)
        }
      ),
      { numRuns: 80 }
    )
  })
})
