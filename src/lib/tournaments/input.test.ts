import { describe, expect, it } from "vitest"

import { streamKind, tournamentInputSchema } from "./input"

describe("stream links", () => {
  it("accepts https Discord and Twitch links", () => {
    expect(streamKind("https://discord.gg/nexus")).toBe("discord")
    expect(streamKind("https://discord.com/channels/1/2")).toBe("discord")
    expect(streamKind("https://www.twitch.tv/nexus")).toBe("twitch")
    expect(streamKind("https://twitch.tv/nexus")).toBe("twitch")
  })

  it("refuses everything else", () => {
    for (const bad of [
      "http://discord.gg/nexus",
      "https://example.com/stream",
      "https://discord.gg.evil.com/x",
      "https://notdiscord.com/x",
      "javascript:alert(1)",
      "discord.gg/nexus",
      "",
    ]) {
      expect(streamKind(bad), bad).toBeNull()
    }
  })

  it("is optional on a tournament and tidied when given", () => {
    const base = {
      name: "Friday Night ARAM",
      formatId: "0a1b2c3d-0000-4000-8000-000000000000",
      startsAt: "2030-01-02T20:00",
      registrationDeadline: "2030-01-01T20:00",
      onlineDetails: "Discord",
      maxEntries: 8,
      entryFee: 0,
      payoutKind: "fixed",
      payoutPlaces: [],
      thirdPlaceMatch: false,
      drawMode: "tiered",
    }
    expect(tournamentInputSchema.parse(base).streamUrl).toBeNull()
    expect(tournamentInputSchema.parse({ ...base, streamUrl: "  " }).streamUrl).toBeNull()
    expect(tournamentInputSchema.parse({ ...base, streamUrl: " https://twitch.tv/nexus " }).streamUrl).toBe(
      "https://twitch.tv/nexus"
    )
    expect(tournamentInputSchema.safeParse({ ...base, streamUrl: "https://youtube.com/x" }).success).toBe(false)
  })
})
