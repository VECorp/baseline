import { describe, expect, it } from "vitest"

import {
  pointLabel,
  replayScore,
  SCORING_FORMATS,
  setsText,
  situation,
  tiebreakServer,
  type Side,
} from "./tennis-score"

const STANDARD = SCORING_FORMATS.bo3_mtb.format
const FULL = SCORING_FORMATS.bo3.format
const NO_AD = SCORING_FORMATS.bo3_noad_mtb.format

const times = (side: Side, n: number): Side[] => Array.from({ length: n }, () => side)
/** A game won to love. */
const game = (side: Side) => times(side, 4)
/** A set won 6-0. */
const bagel = (side: Side) => Array.from({ length: 6 }, () => game(side)).flat()
/** Games alternating a, b, a, b... `n` times. */
const trade = (n: number) => Array.from({ length: n }, (_, i) => game(i % 2 === 0 ? "a" : "b")).flat()

describe("replayScore", () => {
  it("starts at love with the first server serving", () => {
    const s = replayScore(STANDARD, "b", [])
    expect(s).toMatchObject({ sets: [], current: { a: 0, b: 0 }, points: { a: 0, b: 0 }, server: "b", winner: null })
  })

  it("counts 15, 30, 40, deuce and advantage", () => {
    const s = (points: Side[]) => replayScore(STANDARD, "a", points)
    const labels = (points: Side[]) => [pointLabel(s(points), "a", STANDARD), pointLabel(s(points), "b", STANDARD)]
    expect(labels(["a"])).toEqual(["15", "0"])
    expect(labels(["a", "a", "b"])).toEqual(["30", "15"])
    expect(labels([...times("a", 3), ...times("b", 3)])).toEqual(["40", "40"])
    expect(situation(s([...times("a", 3), ...times("b", 3)]), STANDARD)).toBe("Deuce")
    expect(labels([...times("a", 3), ...times("b", 3), "b"])).toEqual(["", "AD"])
    // Back to deuce, then a wins two in a row.
    const game = [...times("a", 3), ...times("b", 3), "b", "a", "a", "a"] as Side[]
    expect(s(game).current).toEqual({ a: 1, b: 0, matchTiebreak: false })
  })

  it("plays a deciding point at deuce with no-ad", () => {
    const s = replayScore(NO_AD, "a", [...times("a", 3), ...times("b", 3)])
    expect(situation(s, NO_AD)).toBe("Deciding point")
    expect(replayScore(NO_AD, "a", [...times("a", 3), ...times("b", 4)]).current).toMatchObject({ a: 0, b: 1 })
  })

  it("changes server every game, across sets", () => {
    expect(replayScore(STANDARD, "a", game("a")).server).toBe("b")
    expect(replayScore(STANDARD, "a", [...game("a"), ...game("b")]).server).toBe("a")
    // Six games in the first set: a served 1, 3, 5, so a serves the first game of set 2.
    const s = replayScore(STANDARD, "a", bagel("a"))
    expect(s.sets).toEqual([{ a: 6, b: 0 }])
    expect(s.server).toBe("a")
  })

  it("wins a set by two games, or 7-5", () => {
    expect(replayScore(STANDARD, "a", [...trade(10), ...game("a"), ...game("a")]).sets).toEqual([{ a: 7, b: 5 }])
    expect(replayScore(STANDARD, "a", [...trade(10), ...game("a")]).sets).toEqual([])
  })

  it("plays a tiebreak at 6-6 with its own serving order", () => {
    const sixAll = trade(12)
    const s = replayScore(STANDARD, "a", sixAll)
    expect(s.tiebreak).toBe(true)
    // a served game 1, so a serves game 13: the first tiebreak point.
    expect(s.server).toBe("a")
    expect(replayScore(STANDARD, "a", [...sixAll, "a"]).server).toBe("b")
    expect(replayScore(STANDARD, "a", [...sixAll, "a", "b"]).server).toBe("b")
    expect(replayScore(STANDARD, "a", [...sixAll, "a", "b", "a"]).server).toBe("a")
    expect(pointLabel(replayScore(STANDARD, "a", [...sixAll, "a", "b", "a"]), "a", STANDARD)).toBe("2")

    // 7-5 in the tiebreak: the set is 7-6 (5), and b (who received first) serves next.
    const won = replayScore(STANDARD, "a", [...sixAll, ...times("a", 5), ...times("b", 5), "a", "a"])
    expect(won.sets).toEqual([{ a: 7, b: 6, tiebreak: { a: 7, b: 5 } }])
    expect(won.server).toBe("b")
    expect(setsText(won.sets)).toBe("7-6(5)")
  })

  it("plays a match tiebreak to 10 at one set all, and ends the match", () => {
    const oneSetAll = [...bagel("a"), ...bagel("b")]
    const s = replayScore(STANDARD, "a", oneSetAll)
    expect(s.current).toEqual({ a: 0, b: 0, matchTiebreak: true })
    expect(s.tiebreak).toBe(true)
    expect(situation(replayScore(STANDARD, "a", [...oneSetAll, ...times("b", 9)]), STANDARD)).toBe("Match point")
    const done = replayScore(STANDARD, "a", [...oneSetAll, ...times("a", 8), ...times("b", 8), "b", "b"])
    expect(done.winner).toBe("b")
    expect(done.server).toBeNull()
    expect(done.current).toBeNull()
    expect(setsText(done.sets)).toBe("6-0 0-6 [8-10]")
    expect(setsText(done.sets, true)).toBe("0-6 6-0 [10-8]")
  })

  it("plays a full third set when the format says so", () => {
    const s = replayScore(FULL, "a", [...bagel("a"), ...bagel("b")])
    expect(s.current).toEqual({ a: 0, b: 0, matchTiebreak: false })
    expect(replayScore(FULL, "a", [...bagel("a"), ...bagel("b"), ...bagel("a")]).winner).toBe("a")
  })

  it("wins in straight sets and ignores points after the end", () => {
    const s = replayScore(STANDARD, "a", [...bagel("a"), ...bagel("a"), "b", "b"])
    expect(s.winner).toBe("a")
    expect(s.setsWon).toEqual({ a: 2, b: 0 })
    expect(s.pointsPlayed).toBe(48)
  })

  it("calls set point and match point", () => {
    const fiveLove = Array.from({ length: 5 }, () => game("a")).flat()
    expect(situation(replayScore(STANDARD, "a", [...fiveLove, ...times("a", 3)]), STANDARD)).toBe("Set point")
    expect(situation(replayScore(STANDARD, "a", [...bagel("a"), ...fiveLove, ...times("a", 3)]), STANDARD)).toBe(
      "Match point"
    )
  })
})

describe("tiebreakServer", () => {
  it("serves one point, then two each", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((n) => tiebreakServer("a", n))).toEqual(["a", "b", "b", "a", "a", "b", "b"])
  })
})
