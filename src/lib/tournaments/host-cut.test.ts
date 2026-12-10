import { describe, expect, it } from "vitest"

import { hostCut } from "./host-cut"

describe("hostCut", () => {
  it("splits what is left after prizes in half", () => {
    // $10 x 10 players, winner takes 50%.
    expect(hostCut(10_000, 5_000)).toEqual({
      feesCents: 10_000,
      prizesCents: 5_000,
      leftoverCents: 5_000,
      hostCents: 2_500,
      nexusCents: 2_500,
    })
  })

  it("gives the odd cent to Nexus", () => {
    const cut = hostCut(1_001, 0)
    expect(cut.hostCents).toBe(500)
    expect(cut.nexusCents).toBe(501)
    expect(cut.hostCents + cut.nexusCents).toBe(cut.leftoverCents)
  })

  it("leaves nothing to share when prizes use all the fees (or more)", () => {
    expect(hostCut(5_000, 5_000).hostCents).toBe(0)
    expect(hostCut(5_000, 9_000)).toMatchObject({ leftoverCents: 0, hostCents: 0, nexusCents: 0 })
  })
})
