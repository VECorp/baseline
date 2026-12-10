import { describe, expect, it } from "vitest"
import { DEFAULT_RATING, expectedScore, replayRatings, type RatedMatch } from "./elo"

const match = (
  id: string,
  a: string[],
  b: string[],
  winner: "A" | "B",
  overrides: Partial<RatedMatch> = {}
): RatedMatch => ({
  matchId: id,
  completedAt: `2026-01-01T00:00:${id.padStart(2, "0")}Z`,
  sideA: a,
  sideB: b,
  winner,
  type: "played",
  ...overrides,
})

describe("elo", () => {
  it("expected score is symmetric", () => {
    expect(expectedScore(1000, 1000)).toBe(0.5)
    expect(expectedScore(1200, 1000) + expectedScore(1000, 1200)).toBeCloseTo(1)
  })

  it("an even match moves both players by K/2", () => {
    const ratings = replayRatings([match("1", ["a"], ["b"], "A")])
    expect(ratings.get("a")).toEqual({ rating: DEFAULT_RATING + 20, matches: 1 })
    expect(ratings.get("b")).toEqual({ rating: DEFAULT_RATING - 20, matches: 1 })
  })

  it("starts players at their profile rating", () => {
    const ratings = replayRatings(
      [match("1", ["a"], ["b"], "B")],
      new Map([
        ["a", 1200],
        ["b", 800],
      ])
    )
    expect(ratings.get("b")!.rating).toBeGreaterThan(800 + 20) // upset: big gain
  })

  it("ignores walkovers and forfeits but counts DQs", () => {
    const ratings = replayRatings([
      match("1", ["a"], ["b"], "A", { type: "walkover" }),
      match("2", ["a"], ["b"], "A", { type: "forfeit" }),
      match("3", ["a"], ["b"], "A", { type: "dq" }),
    ])
    expect(ratings.get("a")!.matches).toBe(1)
  })

  it("uses a smaller K after 10 matches", () => {
    const history = Array.from({ length: 11 }, (_, i) => match(String(i + 1), ["a"], [`opp${i}`], "A"))
    const before = replayRatings(history.slice(0, 10)).get("a")!.rating
    const after = replayRatings(history).get("a")!.rating
    // After 10 rated matches a's K-factor drops from 40 to 20.
    const expected = 20 * (1 - expectedScore(before, DEFAULT_RATING))
    expect(after - before).toBeCloseTo(expected, 9)
  })

  it("team members all receive the team's change", () => {
    const ratings = replayRatings(
      [match("1", ["a", "b"], ["c", "d"], "A")],
      new Map([
        ["a", 1100],
        ["b", 900],
      ])
    )
    expect(ratings.get("a")!.rating - 1100).toBeCloseTo(ratings.get("b")!.rating - 900, 12)
    expect(ratings.get("c")!.rating).toBe(ratings.get("d")!.rating)
  })

  it("replays in (completedAt, matchId) order regardless of input order", () => {
    const history = [
      match("1", ["a"], ["b"], "A"),
      match("2", ["b"], ["c"], "A"),
      match("3", ["c"], ["a"], "A"),
      match("4", ["a"], ["b"], "B"),
    ]
    const forward = replayRatings(history)
    const shuffled = replayRatings([history[2], history[0], history[3], history[1]])
    expect(shuffled).toEqual(forward)
  })

  it("rejects a player on both sides", () => {
    expect(() => replayRatings([match("1", ["a", "b"], ["b"], "A")])).toThrow(/both sides/)
  })
})
