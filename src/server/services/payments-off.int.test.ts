// With no way to pay (production has no card checkout, PAYMENTS_PROVIDER=none,
// and Zelle and PayPal are off under Admin > Settings), every tournament is free
// and no entry fee can fund a prize: no paid entry, no percent-of-pool prizes
// and no money taken at the door. Turning on Zelle, Venmo, Cash App or PayPal allows them.
import { eq } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { payments, registrations } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { resetDatabase } from "@/test/db"
import { createPlayer, createTournamentFor, seedGame, turnOnManualPayments } from "@/test/fixtures"
import { addOfflineRegistration, fulfillPayment, refundRegistration } from "./payments"
import { profileSnapshotFor, startRegistration } from "./registration"

const original = env.PAYMENTS_PROVIDER
const paymentsOff = () => {
  env.PAYMENTS_PROVIDER = "none"
}

describe("with no way to pay", () => {
  beforeEach(resetDatabase)
  afterEach(() => {
    env.PAYMENTS_PROVIDER = original
  })

  it("only creates free tournaments, with prizes the host provides", async () => {
    const game = await seedGame()
    paymentsOff()
    await expect(createTournamentFor(game, { format: "Singles", fee: 10 })).rejects.toThrow(
      /zelle, venmo, cash app or paypal/i
    )
    await expect(
      createTournamentFor(game, { format: "Singles", fee: 0, payoutKind: "percent", payoutPlaces: [75] })
    ).rejects.toThrow(/fixed prizes/i)
    const free = await createTournamentFor(game, { format: "Singles", fee: 0, payoutPlaces: [50] })
    expect(free.entryFeeCents).toBe(0)
    expect(free.payoutKind).toBe("fixed")
  })

  it("refuses paid entries recorded in person but adds free ones", async () => {
    const game = await seedGame()
    paymentsOff()
    const t = await createTournamentFor(game, { format: "Singles", fee: 0, payoutPlaces: [] })
    const [cash, comp] = await Promise.all([createPlayer(game), createPlayer(game)])
    const add = (userId: string, source: "offline" | "comp") =>
      db.transaction(async (tx) =>
        addOfflineRegistration(
          tx,
          { tournamentId: t.id, userId, source, amountCents: 0, note: null, teamId: null },
          await profileSnapshotFor(tx, userId),
          new Date()
        )
      )
    await expect(add(cash.id, "offline")).rejects.toThrow(/paid entries are turned off/i)
    await expect(add(comp.id, "comp")).resolves.toBeTruthy()
  })

  it("registers players for a free tournament right away", async () => {
    const game = await seedGame()
    paymentsOff()
    const t = await createTournamentFor(game, { format: "Singles", fee: 0, payoutPlaces: [] })
    const player = await createPlayer(game)
    const outcome = await startRegistration(
      { userId: player.id, email: player.email },
      t.id,
      { kind: "solo" },
      new Date()
    )
    expect(outcome.status).toBe("confirmed")
  })

  it("takes entry fees, with prizes from them, once Zelle, Venmo, Cash App or PayPal is on", async () => {
    const game = await seedGame()
    paymentsOff()
    await turnOnManualPayments({ zelle: true, paypal: false })
    const t = await createTournamentFor(game, {
      format: "Singles",
      fee: 10,
      payoutKind: "percent",
      payoutPlaces: [75],
    })
    expect(t.entryFeeCents).toBe(1000)
    const player = await createPlayer(game)
    const outcome = await startRegistration(
      { userId: player.id, email: player.email },
      t.id,
      { kind: "solo" },
      new Date()
    )
    expect(outcome.status).toBe("reserved")
  })

  it("won't take a fee for a paid tournament made while payments were on", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", fee: 10 })
    const player = await createPlayer(game)
    paymentsOff()
    await expect(
      startRegistration({ userId: player.id, email: player.email }, t.id, { kind: "solo" }, new Date())
    ).rejects.toThrow(/can't take entry fees/i)
    expect(await db.select().from(payments).where(eq(payments.tournamentId, t.id))).toHaveLength(0)
  })

  it("still refunds a payment through the provider that took it", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", fee: 10 })
    const player = await createPlayer(game)
    const outcome = await startRegistration(
      { userId: player.id, email: player.email },
      t.id,
      { kind: "solo" },
      new Date()
    )
    if (outcome.status !== "checkout") throw new Error("expected a checkout")
    await fulfillPayment(outcome.paymentId, "pi_test", new Date())
    const [registration] = await db.select().from(registrations).where(eq(registrations.userId, player.id))

    paymentsOff()
    await refundRegistration(t.id, registration.id, { reason: "Testing", actorId: null, notify: false })
    const [payment] = await db.select().from(payments).where(eq(payments.id, outcome.paymentId))
    expect(payment.status).toBe("refunded")
  })
})
