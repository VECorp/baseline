import { describe, expect, it } from "vitest"

import {
  DEFAULT_START,
  isProvisional,
  MIN_DEVIATION,
  reliability,
  replayRatings,
  START_DEVIATION,
  startingRating,
  UNKNOWN_DEVIATION,
  winProbability,
  type RatedMatch,
} from "./rating"

let clock = Date.UTC(2026, 0, 1)
function match(sideA: string[], sideB: string[], winner: "A" | "B" = "A", type: RatedMatch["type"] = "played") {
  clock += 3 * 24 * 60 * 60 * 1000
  return { matchId: String(clock), completedAt: new Date(clock).toISOString(), sideA, sideB, winner, type }
}

describe("startingRating", () => {
  it("maps the profile score onto 3.00-10.50, surer when the NTRP level is known", () => {
    expect(startingRating(0, true)).toEqual({ rating: 3, deviation: START_DEVIATION })
    expect(startingRating(1, true).rating).toBe(10.5)
    expect(startingRating(0.5, false)).toEqual({ rating: 6.75, deviation: UNKNOWN_DEVIATION })
    expect(DEFAULT_START).toEqual(startingRating(0.5, false))
  })
})

describe("replayRatings", () => {
  it("moves the winner up and the loser down by the same amount when they're alike", () => {
    const ratings = replayRatings([match(["a"], ["b"])])
    const a = ratings.get("a")!
    const b = ratings.get("b")!
    expect(a.rating).toBeGreaterThan(DEFAULT_START.rating)
    expect(b.rating).toBeLessThan(DEFAULT_START.rating)
    expect(a.rating - DEFAULT_START.rating).toBeCloseTo(DEFAULT_START.rating - b.rating, 6)
    expect(a).toMatchObject({ matches: 1, wins: 1, losses: 0 })
    expect(b).toMatchObject({ matches: 1, wins: 0, losses: 1 })
  })

  it("rewards beating a stronger player more than beating a weaker one", () => {
    const starts = new Map([
      ["me", { rating: 6, deviation: 1 }],
      ["strong", { rating: 8, deviation: 1 }],
      ["weak", { rating: 4, deviation: 1 }],
    ])
    const upset = replayRatings([match(["me"], ["strong"])], starts).get("me")!.rating - 6
    const expectedWin = replayRatings([match(["me"], ["weak"])], starts).get("me")!.rating - 6
    expect(upset).toBeGreaterThan(expectedWin)
    expect(expectedWin).toBeGreaterThan(0)
  })

  it("gets surer with every match, and a new player moves further than an established one", () => {
    const starts = new Map([
      ["new", { rating: 6, deviation: START_DEVIATION }],
      ["old", { rating: 6, deviation: 0.8 }],
    ])
    const opponents = Array.from({ length: 8 }, (_, i) => `o${i}`)
    for (const o of opponents) starts.set(o, { rating: 6, deviation: 0.8 })
    const history = opponents.map((o) => match(["new"], [o]))
    let last = START_DEVIATION
    for (let n = 1; n <= history.length; n += 1) {
      const deviation = replayRatings(history.slice(0, n), starts).get("new")!.deviation
      expect(deviation).toBeLessThan(last)
      last = deviation
    }
    const newGain = replayRatings([match(["new"], ["o0"])], starts).get("new")!.rating - 6
    const oldGain = replayRatings([match(["old"], ["o0"])], starts).get("old")!.rating - 6
    expect(newGain).toBeGreaterThan(oldGain)
  })

  it("stays provisional for the first few matches", () => {
    const starts = new Map([["new", { rating: 6, deviation: START_DEVIATION }]])
    const history = Array.from({ length: 6 }, (_, i) => match(["new"], [`o${i}`], i % 2 ? "A" : "B"))
    for (let i = 0; i < 6; i += 1) starts.set(`o${i}`, { rating: 6, deviation: 1 })
    expect(isProvisional(replayRatings(history.slice(0, 2), starts).get("new")!.deviation)).toBe(true)
    expect(isProvisional(replayRatings(history, starts).get("new")!.deviation)).toBe(false)
  })

  it("grows doubt back during time away, never past where the player started", () => {
    const history = Array.from({ length: 10 }, (_, i) => match(["a"], [`o${i}`]))
    const now = replayRatings(history).get("a")!
    const later = replayRatings(history, new Map(), new Date(clock + 365 * 24 * 60 * 60 * 1000)).get("a")!
    expect(later.rating).toBe(now.rating)
    expect(later.deviation).toBeGreaterThan(now.deviation)
    const decade = replayRatings(history, new Map(), new Date(clock + 3650 * 24 * 60 * 60 * 1000)).get("a")!
    expect(decade.deviation).toBeLessThanOrEqual(UNKNOWN_DEVIATION)
  })

  it("skips walkovers and forfeits, and keeps ratings on the 1-16 scale", () => {
    expect(replayRatings([match(["a"], ["b"], "A", "walkover")]).size).toBe(0)
    const starts = new Map([
      ["top", { rating: 15.9, deviation: 3 }],
      ["low", { rating: 1.1, deviation: 3 }],
    ])
    const history = Array.from({ length: 20 }, () => match(["top"], ["low"]))
    const ratings = replayRatings(history, starts)
    expect(ratings.get("top")!.rating).toBeLessThanOrEqual(16)
    expect(ratings.get("low")!.rating).toBeGreaterThanOrEqual(1)
    expect(ratings.get("top")!.deviation).toBeGreaterThanOrEqual(MIN_DEVIATION)
  })

  it("rates a doubles side as one, moving both partners", () => {
    const ratings = replayRatings([match(["a", "b"], ["c", "d"])])
    expect(ratings.get("a")!.rating).toBeCloseTo(ratings.get("b")!.rating, 6)
    expect(ratings.get("c")!.rating).toBeLessThan(DEFAULT_START.rating)
  })

  it("does not depend on the order history is given in", () => {
    const history = [match(["a"], ["b"]), match(["b"], ["c"]), match(["c"], ["a"], "B")]
    expect(replayRatings([...history].reverse())).toEqual(replayRatings(history))
  })

  it("rejects a player on both sides", () => {
    expect(() => replayRatings([match(["a"], ["a"])])).toThrow()
  })
})

describe("winProbability", () => {
  it("favors the higher rating, and is less sure when the ratings are", () => {
    const sure = winProbability({ rating: 7, deviation: 0.5 }, { rating: 6, deviation: 0.5 })
    const unsure = winProbability({ rating: 7, deviation: 3 }, { rating: 6, deviation: 3 })
    expect(sure).toBeGreaterThan(0.6)
    expect(unsure).toBeGreaterThan(0.5)
    expect(unsure).toBeLessThan(sure)
    expect(winProbability({ rating: 6, deviation: 1 }, { rating: 6, deviation: 1 })).toBeCloseTo(0.5)
  })
})

describe("reliability", () => {
  it("runs from 0% for an unknown newcomer to 100% at the floor", () => {
    expect(reliability(UNKNOWN_DEVIATION)).toBe(0)
    expect(reliability(MIN_DEVIATION)).toBe(100)
    expect(reliability(START_DEVIATION)).toBeGreaterThan(0)
  })
})
