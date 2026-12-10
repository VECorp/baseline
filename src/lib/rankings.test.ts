import { describe, expect, it } from "vitest"

import {
  BEST_RESULTS,
  rankingPoints,
  rankingTotal,
  rankingWindowStart,
  roundFromEnd,
  weekBefore,
  winnerPoints,
} from "./rankings"

describe("winnerPoints", () => {
  it("grows with the size of the bracket, like the ATP's 250, 500 and 1000 events", () => {
    expect([1, 2, 3, 4, 7, 8, 15, 16, 31, 32, 63, 64, 200].map(winnerPoints)).toEqual([
      0, 50, 50, 100, 100, 250, 250, 500, 500, 1000, 1000, 2000, 2000,
    ])
  })
})

describe("roundFromEnd", () => {
  it("reads places as the round a player went out in", () => {
    expect([1, 2, 3, 4, 5, 8, 9, 16, 17].map(roundFromEnd)).toEqual([0, 1, 2, 2, 3, 3, 4, 4, 5])
  })
})

describe("rankingPoints", () => {
  it("gives each round its share of the winner's points", () => {
    // A 16-player bracket is worth 500 to the winner.
    expect([1, 2, 3, 5, 9].map((place) => rankingPoints(place, 16))).toEqual([500, 325, 200, 100, 50])
  })

  it("gives a shared place the points of its best place", () => {
    // 3rd-4th and 5th-8th are stored as their first place.
    expect(rankingPoints(3, 8)).toBe(rankingPoints(4, 8))
    // An 8-player bracket is worth 250, and the quarterfinals get 20% of that.
    expect(rankingPoints(5, 8)).toBe(50)
  })

  it("keeps halving past the last 64, but always gives a finisher a point", () => {
    expect(rankingPoints(33, 64)).toBe(50)
    expect(rankingPoints(65, 128)).toBe(25)
    expect(rankingPoints(129, 256)).toBe(13)
    expect(rankingPoints(3, 4)).toBe(40)
    expect(rankingPoints(2, 2)).toBe(33)
    expect(rankingPoints(1000, 1024)).toBeGreaterThanOrEqual(1)
  })

  it("gives nothing for a bracket of one or an impossible place", () => {
    expect(rankingPoints(1, 1)).toBe(0)
    expect(rankingPoints(0, 8)).toBe(0)
    expect(rankingPoints(9, 8)).toBe(0)
  })
})

describe("rankingTotal", () => {
  it("adds up only the best results", () => {
    const results = [5, 500, 10, ...Array.from({ length: BEST_RESULTS }, () => 20)]
    expect(rankingTotal(results)).toBe(500 + 20 * (BEST_RESULTS - 1))
    expect(rankingTotal([])).toBe(0)
  })
})

describe("ranking window", () => {
  it("covers the 52 weeks before, and moves are measured against a week earlier", () => {
    const asOf = new Date("2026-11-13T12:00:00Z")
    expect(rankingWindowStart(asOf).toISOString()).toBe("2025-11-14T12:00:00.000Z")
    expect(weekBefore(asOf).toISOString()).toBe("2026-11-06T12:00:00.000Z")
  })
})
