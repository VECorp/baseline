import { describe, expect, it } from "vitest"

import {
  MAX_MULTIPLIER,
  PREDICTIONS_START,
  STARTING_POINTS,
  WEEKLY_POINTS,
  crowdChance,
  multiplierIfAdded,
  pointsGranted,
  settleMatch,
  type MatchForSettlement,
  type Pick,
} from "./predictions"

const decided = (winner: "A" | "B", extra: Partial<MatchForSettlement> = {}): MatchForSettlement => ({
  canceled: false,
  status: "completed",
  resultType: "played",
  winnerEntryId: winner,
  participants: ["A", "B"],
  entryAId: "A",
  entryBId: "B",
  ...extra,
})

const pick = (
  id: string,
  entryId: "A" | "B" | "C",
  stake: number,
  opponentEntryId = entryId === "A" ? "B" : "A"
): Pick => ({
  id,
  userId: `u-${id}`,
  entryId,
  opponentEntryId,
  stake,
})

describe("settleMatch", () => {
  it("splits the whole pool among the people who picked the winner", () => {
    const out = settleMatch(decided("A"), [pick("1", "A", 100), pick("2", "A", 300), pick("3", "B", 400)])
    expect(out.get("1")).toEqual({ status: "won", payout: 200 })
    expect(out.get("2")).toEqual({ status: "won", payout: 600 })
    expect(out.get("3")).toEqual({ status: "lost", payout: 0 })
  })

  it("never pays out more than the pool", () => {
    const picks = [pick("1", "A", 7), pick("2", "A", 11), pick("3", "B", 13), pick("4", "B", 17)]
    const out = settleMatch(decided("B"), picks)
    const paid = [...out.values()].reduce((n, o) => n + (o.payout ?? 0), 0)
    expect(paid).toBeLessThanOrEqual(48)
  })

  it(`caps a long shot at ${MAX_MULTIPLIER}x`, () => {
    const out = settleMatch(decided("B"), [pick("1", "A", 1000), pick("2", "B", 10)])
    expect(out.get("2")).toEqual({ status: "won", payout: 10 * MAX_MULTIPLIER })
  })

  it("refunds everyone when nobody picked the winner", () => {
    const out = settleMatch(decided("B"), [pick("1", "A", 50), pick("2", "A", 20)])
    expect(out.get("1")).toEqual({ status: "refunded", payout: 50 })
    expect(out.get("2")).toEqual({ status: "refunded", payout: 20 })
  })

  it("refunds walkovers, voids and canceled tournaments", () => {
    const picks = [pick("1", "A", 50), pick("2", "B", 20)]
    for (const match of [
      decided("A", { resultType: "walkover" }),
      decided("A", { canceled: true }),
      { ...decided("A"), status: "void" as const, winnerEntryId: null, participants: null },
    ]) {
      expect([...settleMatch(match, picks).values()].every((o) => o.status === "refunded")).toBe(true)
    }
  })

  it("keeps undecided picks pending and refunds picks for players no longer in the match", () => {
    const open: MatchForSettlement = {
      ...decided("A"),
      status: "ready",
      resultType: null,
      winnerEntryId: null,
      participants: null,
    }
    const out = settleMatch({ ...open, entryBId: "C" }, [pick("1", "A", 50), pick("2", "C", 20, "A")])
    expect(out.get("1")).toEqual({ status: "refunded", payout: 50 })
    expect(out.get("2")).toEqual({ status: "pending", payout: null })
  })

  it("settles only the picks made for the players in the result", () => {
    const out = settleMatch(decided("A"), [pick("1", "A", 50), pick("2", "C", 20, "A"), pick("3", "B", 50)])
    expect(out.get("2")).toEqual({ status: "refunded", payout: 20 })
    expect(out.get("1")).toEqual({ status: "won", payout: 100 })
  })
})

describe("odds", () => {
  it("shows the crowd's chance and what a new pick would pay", () => {
    expect(crowdChance(0, 0)).toEqual([50, 50])
    expect(crowdChance(300, 100)).toEqual([75, 25])
    expect(multiplierIfAdded(100, 300, 400)).toBe(1.25)
    expect(multiplierIfAdded(100, 0, 1000)).toBe(MAX_MULTIPLIER)
    expect(multiplierIfAdded(100, 0, 0)).toBe(1)
  })
})

describe("pointsGranted", () => {
  it("gives the starting points, then a top-up each full week", () => {
    const day = 24 * 60 * 60 * 1000
    const joined = new Date(PREDICTIONS_START.getTime() + day)
    expect(pointsGranted(joined, new Date(joined.getTime() + 6 * day))).toBe(STARTING_POINTS)
    expect(pointsGranted(joined, new Date(joined.getTime() + 15 * day))).toBe(STARTING_POINTS + 2 * WEEKLY_POINTS)
    // Older accounts count from the day predictions started.
    expect(pointsGranted(new Date("2025-01-01"), new Date(PREDICTIONS_START.getTime() + 8 * day))).toBe(
      STARTING_POINTS + WEEKLY_POINTS
    )
  })
})
