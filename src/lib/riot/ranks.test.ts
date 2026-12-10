import { describe, expect, it } from "vitest"

import { formatRiotRank, rankForTier } from "./ranks"

const RANKS = ["Iron", "Bronze", "Silver", "Gold", "Platinum", "Emerald", "Diamond", "Master+"].map((label) => ({
  label,
}))

describe("Riot ranks", () => {
  it("reads like the client", () => {
    expect(formatRiotRank("EMERALD", "III")).toBe("Emerald III")
    expect(formatRiotRank("GRANDMASTER", "I")).toBe("Grandmaster")
    expect(formatRiotRank("GOLD", null)).toBe("Gold")
  })

  it("count as the Baseline rank of the same name, and Master+ for the top three tiers", () => {
    expect(rankForTier("EMERALD", RANKS)?.label).toBe("Emerald")
    expect(rankForTier("IRON", RANKS)?.label).toBe("Iron")
    for (const tier of ["MASTER", "GRANDMASTER", "CHALLENGER"]) expect(rankForTier(tier, RANKS)?.label).toBe("Master+")
    expect(rankForTier("CHALLENGER", [...RANKS.slice(0, 7), { label: "Master" }])?.label).toBe("Master")
    // Admins renamed it: leave the player's own pick alone.
    expect(rankForTier("GOLD", [{ label: "Gold Tier" }])).toBeNull()
  })
})
