import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { validateScore } from "./scoring"
import type { ResultType } from "./types"

const series = (a: number, b: number) => ({ mode: "series" as const, a, b })

describe("validateScore", () => {
  it("accepts a series the winner won", () => {
    expect(validateScore(series(2, 1), 0, "played")).toBeNull()
    expect(validateScore(series(0, 1), 1, "played")).toBeNull()
    expect(validateScore(series(3, 0), 0, "played")).toBeNull()
  })

  it("needs the winner to win more games, and a series can't end level", () => {
    expect(validateScore(series(2, 1), 1, "played")).toMatch(/more games/)
    expect(validateScore(series(1, 1), 0, "played")).toMatch(/level/)
    expect(validateScore(series(0, 0), 0, "played")).toMatch(/level/)
  })

  it("only takes whole numbers of games", () => {
    expect(validateScore(series(-1, 2), 1, "played")).toMatch(/whole numbers/)
    expect(validateScore(series(1.5, 2), 1, "played")).toMatch(/whole numbers/)
    expect(validateScore(series(Number.NaN, 2), 1, "played")).toMatch(/whole numbers/)
  })

  it("needs the games won for a played match", () => {
    expect(validateScore(undefined, 0, "played")).toBe("Enter the games won")
  })

  it("lets walkovers, forfeits and DQs skip the score, or take any well-formed one", () => {
    for (const type of ["walkover", "forfeit", "dq"] as const) {
      expect(validateScore(undefined, 0, type), type).toBeNull()
      expect(validateScore(series(0, 0), 0, type), type).toBeNull()
      expect(validateScore(series(0, 2), 0, type), type).toBeNull()
      expect(validateScore(series(-1, 2), 0, type), type).toMatch(/whole numbers/)
    }
  })

  it("rejects anything that isn't a series", () => {
    const points = { mode: "points", a: 21, b: 15 } as never
    expect(validateScore(points, 0, "played")).toMatch(/series/)
  })

  it("accepts a played score exactly when the winner won more games", () => {
    fc.assert(
      fc.property(fc.nat(9), fc.nat(9), fc.constantFrom<0 | 1>(0, 1), (a, b, winner) => {
        const ok = validateScore(series(a, b), winner, "played") === null
        expect(ok).toBe(winner === 0 ? a > b : b > a)
      })
    )
  })

  it("never cares who won a match that wasn't played", () => {
    fc.assert(
      fc.property(fc.nat(9), fc.nat(9), fc.constantFrom<ResultType>("walkover", "forfeit", "dq"), (a, b, type) => {
        expect(validateScore(series(a, b), 0, type)).toBe(validateScore(series(a, b), 1, type))
        expect(validateScore(series(a, b), 0, type)).toBeNull()
      })
    )
  })

  it("judges a series the same with its sides swapped", () => {
    fc.assert(
      fc.property(fc.nat(9), fc.nat(9), fc.constantFrom<0 | 1>(0, 1), (a, b, winner) => {
        const swapped = (winner === 0 ? 1 : 0) as 0 | 1
        expect(validateScore(series(a, b), winner, "played") === null).toBe(
          validateScore(series(b, a), swapped, "played") === null
        )
      })
    )
  })
})
