import { describe, expect, it } from "vitest"

import { normalizeRiotId, opggUrl, riotIdSchema, splitRiotId } from "./riot-id"

const parse = (value: string) => riotIdSchema.safeParse(value)

describe("Riot IDs", () => {
  it("accepts a game name and tag, keeping their case", () => {
    expect(parse("Faker#KR1")).toEqual({ success: true, data: "Faker#KR1" })
    expect(parse("Hide on bush#KR1").data).toBe("Hide on bush#KR1")
    expect(parse("Søren#EUW").data).toBe("Søren#EUW")
  })

  it("tidies spaces people type around it", () => {
    expect(normalizeRiotId("  Doublelift  #  NA1 ")).toBe("Doublelift#NA1")
    expect(parse("Big   Fan #NA1").data).toBe("Big Fan#NA1")
  })

  it("needs a 3-16 character name and a 3-5 letter or number tag", () => {
    for (const bad of [
      "",
      "Faker",
      "Faker#",
      "#KR1",
      "Fa#KR1",
      "A".repeat(17) + "#KR1",
      "Faker#K1",
      "Faker#KR123X",
      "Faker#K-1",
      "Fa#ker#KR1",
    ]) {
      expect(parse(bad).success, bad).toBe(false)
    }
    expect(parse("A".repeat(16) + "#12345").success).toBe(true)
  })

  it("links to the NA OP.GG page", () => {
    expect(opggUrl("Faker#KR1")).toBe("https://op.gg/summoners/na/Faker-KR1")
    expect(opggUrl("Hide on bush#KR1")).toBe("https://op.gg/summoners/na/Hide%20on%20bush-KR1")
    expect(opggUrl(" Søren # EUW ")).toBe("https://op.gg/summoners/na/S%C3%B8ren-EUW")
    expect(opggUrl("nope")).toBeNull()
  })

  it("links to the OP.GG page on their server once Riot says which it is", () => {
    expect(opggUrl("Faker#KR1", "kr")).toBe("https://op.gg/summoners/kr/Faker-KR1")
    expect(opggUrl("Caps#EUW", "euw1")).toBe("https://op.gg/summoners/euw/Caps-EUW")
    expect(opggUrl("Someone#OCE", "oc1")).toBe("https://op.gg/summoners/oce/Someone-OCE")
    expect(opggUrl("Someone#NA1", "mars9")).toBe("https://op.gg/summoners/na/Someone-NA1")
  })

  it("splits into its game name and tag", () => {
    expect(splitRiotId("Hide on bush#KR1")).toEqual({ gameName: "Hide on bush", tagLine: "KR1" })
    expect(splitRiotId("nope")).toBeNull()
  })
})
