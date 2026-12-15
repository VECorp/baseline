import { describe, expect, it } from "vitest"

import { ageBand, formatMiles, milesBetween } from "./distance"

describe("milesBetween", () => {
  it("measures straight-line miles", () => {
    // Beverly Hills (90210) to Santa Monica (90401): about 7 miles.
    const miles = milesBetween({ lat: 34.101, lng: -118.415 }, { lat: 34.014, lng: -118.493 })
    expect(miles).toBeGreaterThan(6)
    expect(miles).toBeLessThan(8)
    expect(milesBetween({ lat: 40, lng: -74 }, { lat: 40, lng: -74 })).toBe(0)
  })
})

describe("labels", () => {
  it("rounds distances and ages so they can't pinpoint anyone", () => {
    expect(formatMiles(0.4)).toBe("Under 1 mi")
    expect(formatMiles(4.4)).toBe("4 mi")
    expect(ageBand(17)).toBe("Under 20")
    expect(ageBand(34)).toBe("30s")
  })
})
