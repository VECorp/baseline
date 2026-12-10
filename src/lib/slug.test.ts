import { describe, expect, it } from "vitest"

import { slugify } from "./slug"

describe("slugify", () => {
  it("makes lowercase, dash-separated slugs", () => {
    expect(slugify("Ping Pong Doubles!")).toBe("ping-pong-doubles")
    expect(slugify("  Friday Night Doubles  ")).toBe("friday-night-doubles")
    expect(slugify("Rock & Roll")).toBe("rock-and-roll")
  })

  it("keeps words with apostrophes together", () => {
    expect(slugify("Wimbledon's Centre Court")).toBe("wimbledons-centre-court")
    expect(slugify("Jordan’s Open")).toBe("jordans-open")
  })

  it("drops accents and trims to the max length without a trailing dash", () => {
    expect(slugify("Café Crème")).toBe("cafe-creme")
    expect(slugify("Grand Slam Tennis", 10)).toBe("grand-slam")
  })
})
