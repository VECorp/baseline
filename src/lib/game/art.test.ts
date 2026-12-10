import { describe, expect, it } from "vitest"

import { artFor, GAME_ART, seededRandom } from "./art"

describe("artFor", () => {
  it("draws each built-in surface as a court", () => {
    expect(artFor({ modeName: "Hard", formatName: "Singles" }).pattern).toBe("court")
    expect(artFor({ modeName: "Clay", formatName: "Doubles" }).pattern).toBe("court")
    expect(artFor({ modeName: "clay " }).pattern).toBe("court")
  })

  it("gives the built-in surfaces different colors", () => {
    expect(artFor({ modeName: "Clay" }).palette).not.toEqual(artFor({ modeName: "Grass" }).palette)
    expect(artFor({ modeName: "Hard" }).palette).not.toEqual(artFor({ modeName: "Grass" }).palette)
  })

  it("uses the game's look when there's nothing to go on", () => {
    expect(artFor({})).toBe(GAME_ART)
    expect(artFor({ modeName: null, formatName: null })).toBe(GAME_ART)
  })

  it("gives other modes a stable look of their own", () => {
    const first = artFor({ modeName: "Indoor", formatName: "Doubles" })
    expect(artFor({ modeName: "Indoor", formatName: "Doubles" })).toEqual(first)
    expect(["mesh", "rings", "stripes"]).toContain(first.pattern)
    const looks = new Set(
      ["Indoor", "Carpet", "Sand", "Baseline Blitz", "Rooftop"].map((modeName) =>
        JSON.stringify(artFor({ modeName, formatName: "Singles" }))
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
