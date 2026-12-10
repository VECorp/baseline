import { describe, expect, it } from "vitest"

import { countActiveStrikes, strikeCounts, strikeExpiresAt } from "./strikes"

const at = (iso: string) => new Date(iso)
const strike = (createdAt: string, voidedAt: string | null = null) => ({
  createdAt: at(createdAt),
  voidedAt: voidedAt ? at(voidedAt) : null,
})

describe("strikes", () => {
  it("count for 12 calendar months, to the millisecond", () => {
    const given = strike("2026-03-15T18:30:00.000Z")
    expect(strikeExpiresAt(given.createdAt)).toEqual(at("2027-03-15T18:30:00.000Z"))
    expect(strikeCounts(given, at("2026-03-15T18:30:00.000Z"))).toBe(true)
    expect(strikeCounts(given, at("2027-03-15T18:29:59.999Z"))).toBe(true)
    expect(strikeCounts(given, at("2027-03-15T18:30:00.000Z"))).toBe(false)
  })

  it("end on the last day of a shorter month", () => {
    expect(strikeExpiresAt(at("2028-02-29T12:00:00.000Z"))).toEqual(at("2029-02-28T12:00:00.000Z"))
  })

  it("don't count once voided, or before they were given", () => {
    expect(strikeCounts(strike("2026-03-15T00:00:00Z", "2026-04-01T00:00:00Z"), at("2026-05-01T00:00:00Z"))).toBe(false)
    expect(strikeCounts(strike("2026-03-15T00:00:00Z"), at("2026-03-14T23:59:59Z"))).toBe(false)
  })

  it("add up over the last 12 months only", () => {
    const now = at("2026-11-07T12:00:00Z")
    expect(
      countActiveStrikes(
        [
          strike("2025-11-07T11:59:59Z"), // just over a year ago
          strike("2025-11-07T12:00:01Z"),
          strike("2026-06-01T00:00:00Z", "2026-06-02T00:00:00Z"), // voided
          strike("2026-10-30T00:00:00Z"),
        ],
        now
      )
    ).toBe(2)
    expect(countActiveStrikes([], now)).toBe(0)
  })
})
