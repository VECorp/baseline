import { describe, expect, it } from "vitest"

import { formatLabel } from "./labels"

describe("formatLabel", () => {
  it("adds the game mode when there is one", () => {
    expect(formatLabel({ formatName: "5v5", modeName: "Summoner's Rift" })).toBe("5v5 · Summoner's Rift")
  })

  it("is just the format otherwise, including tournaments from before modes existed", () => {
    expect(formatLabel({ formatName: "Singles" })).toBe("Singles")
    expect(formatLabel({ formatName: "Singles", modeName: null })).toBe("Singles")
  })
})
