import { describe, expect, it } from "vitest"

import { artFor, GAME_ART, seededRandom } from "./art"

describe("artFor", () => {
  it("draws each built-in mode's own map", () => {
    expect(artFor({ modeName: "Summoner's Rift", formatName: "5v5" }).pattern).toBe("rift")
    expect(artFor({ modeName: "ARAM", formatName: "2v2" }).pattern).toBe("abyss")
    expect(artFor({ modeName: "aram " }).pattern).toBe("abyss")
  })

  it("gives the two built-in modes different colors", () => {
    expect(artFor({ modeName: "ARAM" }).palette).not.toEqual(artFor({ modeName: "Summoner's Rift" }).palette)
  })

  it("uses the game's look when there's nothing to go on", () => {
    expect(artFor({})).toBe(GAME_ART)
    expect(artFor({ modeName: null, formatName: null })).toBe(GAME_ART)
  })

  it("gives other modes a stable look of their own", () => {
    const first = artFor({ modeName: "Arena", formatName: "2v2" })
    expect(artFor({ modeName: "Arena", formatName: "2v2" })).toEqual(first)
    expect(["hex", "runes", "shards"]).toContain(first.pattern)
    const looks = new Set(
      ["Arena", "URF", "One for All", "Baseline Blitz", "Ultimate Spellbook"].map((modeName) =>
        JSON.stringify(artFor({ modeName, formatName: "5v5" }))
      )
    )
    expect(looks.size).toBeGreaterThan(1)
  })
})

describe("seededRandom", () => {
  it("repeats for a seed and differs between seeds", () => {
    const a = seededRandom("spring-cup")
    const b = seededRandom("spring-cup")
    const c = seededRandom("summer-cup")
    const first = [a(), a(), a()]
    expect([b(), b(), b()]).toEqual(first)
    expect([c(), c(), c()]).not.toEqual(first)
    for (const n of first) expect(n >= 0 && n < 1).toBe(true)
  })
})
