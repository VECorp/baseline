import { describe, expect, it } from "vitest"
import { hashString, mulberry32, seededShuffle, tieBreakKey } from "./random"

describe("random", () => {
  it("mulberry32 is deterministic and yields [0, 1)", () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    for (let i = 0; i < 1000; i++) {
      const x = a()
      expect(x).toBe(b())
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })

  it("different seeds give different sequences", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)())
  })

  it("seededShuffle returns a permutation and leaves the input alone", () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8]
    const shuffled = seededShuffle(input, mulberry32(7))
    expect([...shuffled].sort((x, y) => x - y)).toEqual(input)
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(seededShuffle(input, mulberry32(7))).toEqual(shuffled)
  })

  it("hashString and tieBreakKey are stable 32-bit values", () => {
    expect(hashString("baseline")).toBe(hashString("baseline"))
    expect(hashString("a")).not.toBe(hashString("b"))
    expect(tieBreakKey(1, "x")).toBeLessThan(2 ** 32)
    expect(tieBreakKey(1, "x")).not.toBe(tieBreakKey(2, "x"))
  })
})
