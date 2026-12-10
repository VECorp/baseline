import { describe, expect, it } from "vitest"

import { dateParts, formatCompactMoney, formatPoints, formatTimeLeft, joinList } from "./format"

describe("dateParts", () => {
  it("splits a moment into calendar-block parts in the community's time zone", () => {
    // 1 AM UTC on Nov 15 is still the evening of Nov 14 in New York.
    expect(dateParts(new Date("2026-11-15T01:30:00Z"), "America/New_York")).toEqual({
      month: "Nov",
      day: "14",
      weekday: "Sat",
      time: "8:30 PM",
    })
    expect(dateParts(new Date("2026-11-15T01:30:00Z"), "UTC")).toEqual({
      month: "Nov",
      day: "15",
      weekday: "Sun",
      time: "1:30 AM",
    })
  })
})

describe("joinList", () => {
  it("joins with commas and a final conjunction", () => {
    expect(joinList([])).toBe("")
    expect(joinList(["1v1"])).toBe("1v1")
    expect(joinList(["ARAM", "Summoner's Rift"], "or")).toBe("ARAM or Summoner's Rift")
    expect(joinList(["1v1", "2v2", "3v3", "5v5"])).toBe("1v1, 2v2, 3v3 and 5v5")
  })
})

describe("formatTimeLeft", () => {
  const now = new Date("2026-11-09T12:00:00Z")
  const later = (seconds: number) => new Date(now.getTime() + seconds * 1000)

  it("counts down in the two biggest units", () => {
    expect(formatTimeLeft(later(3 * 86400 + 4 * 3600 + 59), now)).toBe("3d 4h")
    expect(formatTimeLeft(later(4 * 3600 + 7 * 60), now)).toBe("4h 07m")
    expect(formatTimeLeft(later(12 * 60 + 5), now)).toBe("12m 05s")
    expect(formatTimeLeft(later(1), now)).toBe("0m 01s")
  })

  it("is null once the moment has passed", () => {
    expect(formatTimeLeft(now, now)).toBeNull()
    expect(formatTimeLeft(later(-60), now)).toBeNull()
  })
})

describe("formatCompactMoney", () => {
  it("keeps small amounts whole and shortens thousands", () => {
    expect(formatCompactMoney(0)).toBe("$0")
    expect(formatCompactMoney(45_049)).toBe("$450")
    expect(formatCompactMoney(120_000)).toBe("$1.2k")
    expect(formatCompactMoney(300_000)).toBe("$3k")
    expect(formatCompactMoney(1_250_000)).toBe("$13k")
  })
})

describe("formatPoints", () => {
  it("groups thousands", () => {
    expect([0, 7, 250, 1250, 12000].map(formatPoints)).toEqual(["0", "7", "250", "1,250", "12,000"])
  })
})
