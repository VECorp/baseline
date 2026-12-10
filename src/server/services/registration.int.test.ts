import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { payments, registrations } from "@/lib/db/schema"
import { createPlayer, createTournamentFor, registerPaid, seedGame } from "@/test/fixtures"
import { resetDatabase } from "@/test/db"
import { fulfillPayment } from "./payments"
import { HOLD_MINUTES, startRegistration } from "./registration"

describe("registration", () => {
  beforeEach(resetDatabase)

  it("never sells more spots than there are, even when everyone registers at once", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 3 })
    const players = await Promise.all(Array.from({ length: 8 }, () => createPlayer(game)))

    const attempts = await Promise.allSettled(
      players.map((p) => startRegistration({ userId: p.id, email: p.email }, t.id, { kind: "solo" }, new Date()))
    )

    expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(3)
    for (const failed of attempts.filter((a) => a.status === "rejected")) {
      expect((failed as PromiseRejectedResult).reason.message).toMatch(/filled up/i)
    }
    const held = await db.select().from(registrations).where(eq(registrations.tournamentId, t.id))
    expect(held).toHaveLength(3)
  })

  it("confirms a payment once, however many times the webhook arrives", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles" })
    const player = await createPlayer(game)
    const outcome = await startRegistration(
      { userId: player.id, email: player.email },
      t.id,
      { kind: "solo" },
      new Date()
    )
    expect(outcome.status).toBe("checkout")
    if (outcome.status !== "checkout") return

    const first = await fulfillPayment(outcome.paymentId, "pi_test", new Date())
    const again = await fulfillPayment(outcome.paymentId, "pi_test", new Date())

    expect(first.kind).toBe("confirmed")
    expect(again.kind).toBe("already")
    const [registration] = await db.select().from(registrations).where(eq(registrations.userId, player.id))
    expect(registration.status).toBe("confirmed")
    const [payment] = await db.select().from(payments).where(eq(payments.id, outcome.paymentId))
    expect(payment.status).toBe("succeeded")
  })

  it("honors a late payment while there's room, and refunds it once the field filled up", async () => {
    const game = await seedGame()
    // Two spots, one already taken: one left to race for.
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 2 })
    const [early, slow, fast] = await Promise.all([createPlayer(game), createPlayer(game), createPlayer(game)])
    await registerPaid(t, early)
    const start = new Date()
    const late = new Date(start.getTime() + (HOLD_MINUTES + 5) * 60_000)

    const slowCheckout = await startRegistration({ userId: slow.id, email: slow.email }, t.id, { kind: "solo" }, start)
    // The hold has lapsed, so someone else can take the only spot...
    const fastCheckout = await startRegistration({ userId: fast.id, email: fast.email }, t.id, { kind: "solo" }, late)
    if (slowCheckout.status !== "checkout" || fastCheckout.status !== "checkout") throw new Error("expected checkouts")
    expect((await fulfillPayment(fastCheckout.paymentId, "pi_fast", late)).kind).toBe("confirmed")

    // ...and the slow payer's money comes back.
    const outcome = await fulfillPayment(slowCheckout.paymentId, "pi_slow", late)
    expect(outcome).toEqual({ kind: "refund_needed", reason: "full" })
    const [payment] = await db.select().from(payments).where(eq(payments.id, slowCheckout.paymentId))
    expect(payment.status).toBe("refunded")
  })
})
