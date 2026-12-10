import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  allocatePayouts,
  placeAmounts,
  playerPrizes,
  validatePayoutStructure,
  winnerPrize,
  type PayoutStructure,
  type PrizeRule,
} from "./payouts"

describe("placeAmounts", () => {
  it("returns fixed amounts as configured", () => {
    expect(placeAmounts({ kind: "fixed", cents: [20000, 7500, 2500] }, 0)).toEqual([20000, 7500, 2500])
  })

  it("splits a percent pool exactly (60/25/15 of $10.01)", () => {
    expect(placeAmounts({ kind: "percent", basisPoints: [6000, 2500, 1500] }, 1001)).toEqual([601, 250, 150])
  })

  it("keeps the house share when percentages add up to less than 100%", () => {
    const amounts = placeAmounts({ kind: "percent", basisPoints: [5000, 3000] }, 10000)
    expect(amounts).toEqual([5000, 3000])
  })

  it("handles a zero pool and zero percentages", () => {
    expect(placeAmounts({ kind: "percent", basisPoints: [6000, 4000] }, 0)).toEqual([0, 0])
    expect(placeAmounts({ kind: "percent", basisPoints: [0, 0] }, 5000)).toEqual([0, 0])
  })

  it("rejects more than 100% and negative amounts", () => {
    expect(validatePayoutStructure({ kind: "percent", basisPoints: [6000, 5000] })).toMatch(/more than 100%/)
    expect(() => placeAmounts({ kind: "fixed", cents: [-1] }, 0)).toThrow()
    expect(() => placeAmounts({ kind: "percent", basisPoints: [10000] }, 1.5)).toThrow()
  })

  it("pays exactly floor(pool x total%) and never more, in non-increasing amounts", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 50_000_000 }),
        fc.array(fc.integer({ min: 0, max: 10000 }), { minLength: 1, maxLength: 8 }),
        (pool, raw) => {
          // Scale down so the percentages add up to at most 100%.
          const rawTotal = raw.reduce((s, v) => s + v, 0)
          const scale = rawTotal > 10000 ? 10000 / rawTotal : 1
          const basisPoints = raw.map((v) => Math.floor(v * scale)).sort((a, b) => b - a)
          const totalBp = basisPoints.reduce((s, v) => s + v, 0)
          const amounts = placeAmounts({ kind: "percent", basisPoints }, pool)
          const paid = amounts.reduce((s, v) => s + v, 0)
          expect(paid).toBe(Math.floor((pool * totalBp) / 10000))
          expect(paid).toBeLessThanOrEqual(pool)
          amounts.forEach((v, i) => {
            expect(Number.isInteger(v) && v >= 0).toBe(true)
            if (i > 0) expect(v).toBeLessThanOrEqual(amounts[i - 1])
          })
        }
      )
    )
  })
})

describe("allocatePayouts", () => {
  it("pays one entry per place", () => {
    const groups = [
      { place: 1, entries: ["a"] },
      { place: 2, entries: ["b"] },
    ]
    expect(allocatePayouts(groups, [20000, 7500])).toEqual({
      payouts: [
        { entryId: "a", placeFrom: 1, placeTo: 1, cents: 20000 },
        { entryId: "b", placeFrom: 2, placeTo: 2, cents: 7500 },
      ],
      unclaimedCents: 0,
    })
  })

  it("refuses standings from a round that's still being played", () => {
    expect(() => allocatePayouts([{ place: 5, entries: ["a"], span: 4 }], [100])).toThrow(/final standings/)
  })

  it("tied semifinal losers split the 3rd and 4th prizes: ($25 + $0) / 2", () => {
    const { payouts } = allocatePayouts([{ place: 3, entries: ["c", "d"] }], [20000, 7500, 2500])
    expect(payouts).toEqual([
      { entryId: "c", placeFrom: 3, placeTo: 4, cents: 1250 },
      { entryId: "d", placeFrom: 3, placeTo: 4, cents: 1250 },
    ])
  })

  it("gives spare cents to the better seed (2501 split two ways)", () => {
    const { payouts } = allocatePayouts([{ place: 1, entries: ["low", "high"] }], [2501], ["high", "low"])
    expect(payouts.map((p) => [p.entryId, p.cents])).toEqual([
      ["high", 1251],
      ["low", 1250],
    ])
  })

  it("reports places nobody reached as unclaimed", () => {
    const result = allocatePayouts(
      [
        { place: 1, entries: ["a"] },
        { place: 2, entries: ["b"] },
      ],
      [10000, 5000, 2500, 1000]
    )
    expect(result.unclaimedCents).toBe(3500)
  })

  it("only returns lines with money", () => {
    const { payouts } = allocatePayouts(
      [
        { place: 1, entries: ["a"] },
        { place: 2, entries: ["b"] },
      ],
      [10000]
    )
    expect(payouts.map((p) => p.entryId)).toEqual(["a"])
  })

  it("rejects overlapping places", () => {
    expect(() =>
      allocatePayouts(
        [
          { place: 1, entries: ["a", "b"] },
          { place: 2, entries: ["c"] },
        ],
        [100, 50]
      )
    ).toThrow(/twice/)
  })

  it("never creates or loses a cent", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 6 }),
        fc.array(fc.integer({ min: 0, max: 100_000 }), { minLength: 0, maxLength: 12 }),
        (sizes, perPlace) => {
          let place = 1
          let n = 0
          const groups = sizes.map((size) => {
            const group = { place, entries: Array.from({ length: size }, () => `e${n++}`) }
            place += size
            return group
          })
          const { payouts, unclaimedCents } = allocatePayouts(groups, perPlace)
          const paid = payouts.reduce((s, p) => s + p.cents, 0)
          expect(paid + unclaimedCents).toBe(perPlace.reduce((s, v) => s + v, 0))
        }
      )
    )
  })
})

describe("playerPrizes and winnerPrize (Baseline's prize rule)", () => {
  // The winner takes 75% of entry fees, at most 50x a $10 entry per player, rounded up to the dollar.
  const RULE: PrizeRule = { capPerPlayerCents: 50 * 1000, roundUpTo: 100 }
  const SEVENTY_FIVE: PayoutStructure = { kind: "percent", basisPoints: [7500] }

  it("caps a big field: 80 players at $10 make $800, 75% is $600, the winner takes $500", () => {
    expect(winnerPrize(SEVENTY_FIVE, 80 * 1000, 1, RULE)).toEqual({ entryCents: 50000, perPlayerCents: 50000 })
  })

  it("caps each player, not the team: 2v2 with 200 players pays each winner $500", () => {
    // $2,000 pool, 75% = $1,500 for the team = $750 each, capped at $500 each.
    expect(winnerPrize(SEVENTY_FIVE, 200 * 1000, 2, RULE)).toEqual({ entryCents: 100000, perPlayerCents: 50000 })
  })

  it("rounds a share up to the next dollar", () => {
    // 3 players at $10: 75% of $30 is $22.50, paid as $23.
    expect(winnerPrize(SEVENTY_FIVE, 3000, 1, RULE)).toEqual({ entryCents: 2300, perPlayerCents: 2300 })
    // 2v2 with 6 players: 75% of $60 is $45 for the team, $22.50 each, paid as $23 each.
    expect(winnerPrize(SEVENTY_FIVE, 6000, 2, RULE)).toEqual({ entryCents: 4600, perPlayerCents: 2300 })
  })

  it("never pays out more than the pool, rounding to the cent when a dollar won't fit", () => {
    const all: PayoutStructure = { kind: "percent", basisPoints: [10000] }
    // 100% of $2.50 can't round up to $3.
    expect(winnerPrize(all, 250, 1, RULE)).toEqual({ entryCents: 250, perPlayerCents: 250 })
    // Two players can't split 101 cents evenly upward within a 101-cent pool, so each gets 50.
    expect(winnerPrize(all, 101, 2, RULE)).toEqual({ entryCents: 100, perPlayerCents: 50 })
  })

  it("splits tied entries' lines per player too", () => {
    const lines = [
      { entryId: "a", placeFrom: 3, placeTo: 4, cents: 1251 },
      { entryId: "b", placeFrom: 3, placeTo: 4, cents: 1250 },
    ]
    const result = playerPrizes(lines, () => 2, { capPerPlayerCents: null, roundUpTo: 100 }, 10000)
    expect(result.map((l) => [l.perPlayerCents, l.cents])).toEqual([
      [700, 1400],
      [700, 1400],
    ])
  })

  it("rejects bad rules", () => {
    expect(() => playerPrizes([], () => 1, { capPerPlayerCents: null, roundUpTo: 0 }, 0)).toThrow()
    expect(() => playerPrizes([], () => 1, { capPerPlayerCents: 1.5, roundUpTo: 100 }, 0)).toThrow()
  })

  it("keeps every share equal, capped, and the total within the pool", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.array(fc.integer({ min: 0, max: 10000 }), { minLength: 1, maxLength: 6 }),
        fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 6, maxLength: 6 }),
        fc.option(fc.integer({ min: 0, max: 1_000_000 }), { nil: null }),
        fc.constantFrom(1, 100, 500),
        (pool, raw, sizes, cap, roundUpTo) => {
          const rawTotal = raw.reduce((s, v) => s + v, 0)
          const scale = rawTotal > 10000 ? 10000 / rawTotal : 1
          const basisPoints = raw.map((v) => Math.floor(v * scale))
          const amounts = placeAmounts({ kind: "percent", basisPoints }, pool)
          const lines = amounts.map((cents, i) => ({ entryId: `e${i}`, placeFrom: i + 1, placeTo: i + 1, cents }))
          const result = playerPrizes(
            lines,
            (id) => sizes[Number(id.slice(1))],
            { capPerPlayerCents: cap, roundUpTo },
            pool
          )
          expect(result.reduce((s, l) => s + l.cents, 0)).toBeLessThanOrEqual(pool)
          for (const line of result) {
            expect(line.cents).toBe(line.perPlayerCents * line.players)
            if (cap !== null) expect(line.perPlayerCents).toBeLessThanOrEqual(cap)
          }
        }
      )
    )
  })
})
