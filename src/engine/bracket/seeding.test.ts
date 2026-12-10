import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { bracketSizeFor, drawLabels, seedOrder, seedTier } from "./seeding"

const POWERS = [2, 4, 8, 16, 32, 64]

describe("seedOrder", () => {
  it("matches the standard order", () => {
    expect(seedOrder(2)).toEqual([1, 2])
    expect(seedOrder(4)).toEqual([1, 4, 2, 3])
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6])
  })

  it.each(POWERS)("balances a bracket of %i", (size) => {
    const order = seedOrder(size)
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: size }, (_, i) => i + 1))
    for (let p = 0; p < size; p += 2) expect(order[p] + order[p + 1]).toBe(size + 1)
    const half = (seed: number) => Math.floor(order.indexOf(seed) / (size / 2))
    expect(half(1)).not.toBe(half(2))
    if (size >= 4) {
      const quarter = (seed: number) => Math.floor(order.indexOf(seed) / (size / 4))
      expect(new Set([1, 2, 3, 4].map(quarter)).size).toBe(4)
    }
    if (size >= 8) {
      // Every quarter holds whole first-round pairs, so quarters total the same.
      const sums = [0, 1, 2, 3].map((q) => order.slice((q * size) / 4, ((q + 1) * size) / 4).reduce((s, v) => s + v, 0))
      expect(new Set(sums).size).toBe(1)
    }
  })

  it("rejects sizes that aren't powers of two", () => {
    expect(() => seedOrder(6)).toThrow()
    expect(() => seedOrder(1)).toThrow()
  })
})

describe("bracketSizeFor", () => {
  it("rounds up to a power of two", () => {
    expect([2, 3, 4, 5, 8, 9, 16, 17, 33, 64].map(bracketSizeFor)).toEqual([2, 4, 4, 8, 8, 16, 16, 32, 64, 64])
    expect(() => bracketSizeFor(1)).toThrow(/at least 2/)
  })
})

describe("drawLabels", () => {
  it("strict keeps every seed's label", () => {
    expect(drawLabels(6, 8, "strict", 1)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it("tiers are 3-4, 5-8, 9-16, ...", () => {
    expect([1, 2, 3, 4, 5, 8, 9, 16, 17].map(seedTier)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4])
  })

  it("tiered draws only shuffle within a tier and bye status", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 64 }), fc.integer({ min: 0, max: 2 ** 31 }), (count, seed) => {
        const size = bracketSizeFor(count)
        const byes = size - count
        const labels = drawLabels(count, size, "tiered", seed)
        expect([...labels].sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i + 1))
        labels.forEach((label, i) => {
          const seedNumber = i + 1
          if (seedNumber <= 2) expect(label).toBe(seedNumber)
          expect(seedTier(label)).toBe(seedTier(seedNumber))
          expect(label <= byes).toBe(seedNumber <= byes)
        })
        expect(drawLabels(count, size, "tiered", seed)).toEqual(labels)
      })
    )
  })

  it("different seeds give different draws", () => {
    const draws = new Set([1, 2, 3, 4, 5].map((seed) => drawLabels(16, 16, "tiered", seed).join(",")))
    expect(draws.size).toBeGreaterThan(1)
  })
})
