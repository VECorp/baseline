import { describe, expect, it } from "vitest"

import { hostCut } from "./host-cut"
import { prizeOutlook, projectedPrizesCents } from "./prizes"

// A $10 entry where the winner takes 50% of the entry fees (1st place: 5000 basis points).
const winnerTakesHalf = [5000]
const t = (prizeCapMultiple: number | null) => ({
  payoutKind: "percent" as const,
  prizeCapMultiple,
  entryFeeCents: 1000,
  teamSize: 1,
})
const places = winnerTakesHalf.map((basisPoints) => ({ amountCents: null, basisPoints }))

describe("a $10, winner-takes-50% tournament", () => {
  it("pays the winner $50 with 10 players", () => {
    const outlook = prizeOutlook(t(5), winnerTakesHalf, 10_000, 10_000)
    expect(outlook?.now.perPlayerCents).toBe(5_000)
  })

  it("pays $50 with 20 players when capped at 5x", () => {
    const outlook = prizeOutlook(t(5), winnerTakesHalf, 20_000, 20_000)
    expect(outlook?.now.perPlayerCents).toBe(5_000)
    expect(outlook?.capped).toBe(true)
  })

  it("pays $100 with 20 players and no cap", () => {
    const outlook = prizeOutlook(t(null), winnerTakesHalf, 20_000, 20_000)
    expect(outlook?.now.perPlayerCents).toBe(10_000)
    expect(outlook?.capped).toBe(false)
  })

  it("pays $100 with 20 players at a 10x cap", () => {
    expect(prizeOutlook(t(10), winnerTakesHalf, 20_000, 20_000)?.now.perPlayerCents).toBe(10_000)
  })
})

describe("projectedPrizesCents", () => {
  it("projects percent prizes with the cap", () => {
    expect(projectedPrizesCents(t(null), places, 20_000)).toBe(10_000)
    expect(projectedPrizesCents(t(5), places, 20_000)).toBe(5_000)
  })

  it("adds up fixed prizes", () => {
    const fixed = [
      { amountCents: 4_000, basisPoints: null },
      { amountCents: 1_000, basisPoints: null },
    ]
    expect(projectedPrizesCents({ ...t(null), payoutKind: "fixed" }, fixed, 20_000)).toBe(5_000)
  })

  it("leaves half of what's left after prizes to the host", () => {
    const cut = hostCut(20_000, projectedPrizesCents(t(null), places, 20_000))
    expect(cut).toMatchObject({ leftoverCents: 10_000, hostCents: 5_000, baselineCents: 5_000 })
  })
})
