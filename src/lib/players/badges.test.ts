import { describe, expect, it } from "vitest"

import { BADGE_COUNT, BADGES, earnedBadges, longestWinStreak, type BadgeRecord } from "./badges"

const NEWCOMER: BadgeRecord = {
  tournaments: 0,
  formats: 0,
  wins: 0,
  podiums: 0,
  titles: 0,
  longestWinStreak: 0,
  winningsCents: 0,
  topSeedWins: 0,
}

describe("earnedBadges", () => {
  it("gives a newcomer nothing", () => {
    expect(earnedBadges(NEWCOMER)).toEqual([])
  })

  it("gives a first tournament and a first win their badges", () => {
    expect(earnedBadges({ ...NEWCOMER, tournaments: 1, formats: 1 })).toEqual(["debut"])
    expect(earnedBadges({ ...NEWCOMER, tournaments: 1, formats: 1, wins: 1, longestWinStreak: 1 })).toEqual([
      "first-win",
      "debut",
    ])
  })

  it("lists every badge a decorated player earned, highest-signal first", () => {
    const legend: BadgeRecord = {
      tournaments: 12,
      formats: 3,
      wins: 40,
      podiums: 6,
      titles: 4,
      longestWinStreak: 7,
      winningsCents: 25_000,
      topSeedWins: 2,
    }
    expect(earnedBadges(legend)).toEqual([
      "dynasty",
      "giant-slayer",
      "streak-5",
      "in-the-money",
      "podium",
      "flex",
      "veteran",
      "first-win",
      "debut",
    ])
  })

  it("upgrades Champion to Dynasty at three titles", () => {
    const winner = { ...NEWCOMER, tournaments: 2, wins: 4, podiums: 2 }
    expect(earnedBadges({ ...winner, titles: 2 })).toContain("champion")
    expect(earnedBadges({ ...winner, titles: 3 })).toContain("dynasty")
    expect(earnedBadges({ ...winner, titles: 3 })).not.toContain("champion")
  })

  it("needs the full thresholds", () => {
    const close = { ...NEWCOMER, tournaments: 9, formats: 2, wins: 4, longestWinStreak: 4 }
    expect(earnedBadges(close)).toEqual(["first-win", "debut"])
  })

  it("can earn every badge but one (Dynasty and Champion are one step)", () => {
    const all = earnedBadges({
      tournaments: 10,
      formats: 3,
      wins: 5,
      podiums: 1,
      titles: 3,
      longestWinStreak: 5,
      winningsCents: 1,
      topSeedWins: 1,
    })
    expect(all).toHaveLength(BADGE_COUNT - 1)
    expect(Object.keys(BADGES).filter((key) => !all.includes(key as keyof typeof BADGES))).toEqual(["champion"])
  })
})

describe("longestWinStreak", () => {
  it("finds the longest run of wins anywhere in the results", () => {
    expect(longestWinStreak([])).toBe(0)
    expect(longestWinStreak([false, false])).toBe(0)
    expect(longestWinStreak([true, true, false, true, true, true, false, true])).toBe(3)
  })
})
