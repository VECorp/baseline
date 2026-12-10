import { describe, expect, it } from "vitest"

import { streamKind, tournamentInputSchema } from "./input"

describe("stream links", () => {
  it("accepts https Discord and Twitch links", () => {
    expect(streamKind("https://discord.gg/baseline")).toBe("discord")
    expect(streamKind("https://discord.com/channels/1/2")).toBe("discord")
    expect(streamKind("https://www.twitch.tv/baseline")).toBe("twitch")
    expect(streamKind("https://twitch.tv/baseline")).toBe("twitch")
  })

  it("refuses everything else", () => {
    for (const bad of [
      "http://discord.gg/baseline",
      "https://example.com/stream",
      "https://discord.gg.evil.com/x",
      "https://notdiscord.com/x",
      "javascript:alert(1)",
      "discord.gg/baseline",
      "",
    ]) {
      expect(streamKind(bad), bad).toBeNull()
    }
  })

  it("is optional on a tournament and tidied when given", () => {
    const base = {
      name: "Friday Night Doubles",
      formatId: "0a1b2c3d-0000-4000-8000-000000000000",
      startsAt: "2030-01-02T20:00",
      registrationDeadline: "2030-01-01T20:00",
      venueDetails: "Discord",
      maxEntries: 8,
      entryFee: 0,
      payoutKind: "fixed",
      payoutPlaces: [],
      thirdPlaceMatch: false,
      drawMode: "tiered",
    }
    expect(tournamentInputSchema.parse(base).streamUrl).toBeNull()
    expect(tournamentInputSchema.parse({ ...base, streamUrl: "  " }).streamUrl).toBeNull()
    expect(tournamentInputSchema.parse({ ...base, streamUrl: " https://twitch.tv/baseline " }).streamUrl).toBe(
      "https://twitch.tv/baseline"
    )
    expect(tournamentInputSchema.safeParse({ ...base, streamUrl: "https://youtube.com/x" }).success).toBe(false)
  })
})
