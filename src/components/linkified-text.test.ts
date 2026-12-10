import { describe, expect, it } from "vitest"

import { splitLinks } from "./linkified-text"

describe("finding links in typed text", () => {
  it("links web addresses, leaving the punctuation around them as text", () => {
    expect(splitLinks("Join https://discord.gg/abc. Lobby opens at 6.")).toEqual([
      { text: "Join " },
      { text: "https://discord.gg/abc", href: "https://discord.gg/abc" },
      { text: ". Lobby opens at 6." },
    ])
    expect(splitLinks("(see www.example.com/rules)")).toEqual([
      { text: "(see " },
      { text: "www.example.com/rules", href: "https://www.example.com/rules" },
      { text: ")" },
    ])
  })

  it("leaves text without links alone, and never links other schemes", () => {
    expect(splitLinks("Lobby: ARAM-42, password hoops")).toEqual([{ text: "Lobby: ARAM-42, password hoops" }])
    expect(splitLinks("javascript:alert(1)")).toEqual([{ text: "javascript:alert(1)" }])
  })

  it("finds several, across lines", () => {
    const parts = splitLinks("Discord: https://discord.gg/abc\nRules: https://example.com/rules?x=1&y=2")
    expect(parts.filter((p) => "href" in p).map((p) => p.text)).toEqual([
      "https://discord.gg/abc",
      "https://example.com/rules?x=1&y=2",
    ])
  })
})
