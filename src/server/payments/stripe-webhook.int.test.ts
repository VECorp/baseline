// Stripe card payments: the webhook is what enters a player, never the success
// page. Events are handed over as Stripe sends them (already verified).
import { eq } from "drizzle-orm"
import type Stripe from "stripe"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { payments, registrations } from "@/lib/db/schema"
import { startRegistration } from "@/server/services/registration"
import { createPlayer, createTournamentFor, seedGame } from "@/test/fixtures"
import { resetDatabase } from "@/test/db"
import { handleStripeEvent } from "./stripe-webhook"

function sessionEvent(
  type: "checkout.session.completed" | "checkout.session.async_payment_succeeded" | "checkout.session.expired",
  paymentId: string,
  paymentStatus: "paid" | "unpaid" = "paid"
) {
  return {
    id: `evt_${type}_${paymentId}`,
    type,
    data: {
      object: {
        id: `cs_test_${paymentId}`,
        object: "checkout.session",
        client_reference_id: paymentId,
        metadata: { paymentId },
        payment_intent: `pi_test_${paymentId}`,
        payment_status: paymentStatus,
      },
    },
  } as unknown as Stripe.Event
}

async function checkout() {
  const game = await seedGame()
  const t = await createTournamentFor(game, { format: "Singles" })
  const player = await createPlayer(game)
  const outcome = await startRegistration(
    { userId: player.id, email: player.email },
    t.id,
    { kind: "solo" },
    new Date()
  )
  if (outcome.status !== "checkout") throw new Error(`expected a checkout, got ${outcome.status}`)
  return { player, paymentId: outcome.paymentId }
}

async function state(paymentId: string, userId: string) {
  const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId))
  const [registration] = await db.select().from(registrations).where(eq(registrations.userId, userId))
  return { payment: payment.status, providerPaymentId: payment.providerPaymentId, registration: registration.status }
}

describe("Stripe webhook", () => {
  beforeEach(resetDatabase)

  it("enters the player once the card payment goes through, however often Stripe sends it", async () => {
    const { player, paymentId } = await checkout()
    expect(await handleStripeEvent(sessionEvent("checkout.session.completed", paymentId), new Date())).toBe("confirmed")
    expect(await handleStripeEvent(sessionEvent("checkout.session.completed", paymentId), new Date())).toBe("already")
    expect(await state(paymentId, player.id)).toEqual({
      payment: "succeeded",
      providerPaymentId: `pi_test_${paymentId}`,
      registration: "confirmed",
    })
  })

  it("waits for a delayed payment to clear before entering them", async () => {
    const { player, paymentId } = await checkout()
    const pending = sessionEvent("checkout.session.completed", paymentId, "unpaid")
    expect(await handleStripeEvent(pending, new Date())).toBe("ignored")
    expect((await state(paymentId, player.id)).registration).toBe("pending")

    const cleared = sessionEvent("checkout.session.async_payment_succeeded", paymentId)
    expect(await handleStripeEvent(cleared, new Date())).toBe("confirmed")
    expect((await state(paymentId, player.id)).registration).toBe("confirmed")
  })

  it("frees the spot when the checkout expires unpaid", async () => {
    const { player, paymentId } = await checkout()
    expect(await handleStripeEvent(sessionEvent("checkout.session.expired", paymentId), new Date())).toBe("released")
    const after = await state(paymentId, player.id)
    expect(after.payment).toBe("expired")
    expect(after.registration).not.toBe("pending")
  })

  it("ignores events it doesn't handle", async () => {
    const event = { id: "evt_other", type: "customer.created", data: { object: {} } } as unknown as Stripe.Event
    expect(await handleStripeEvent(event, new Date())).toBe("ignored")
  })
})
