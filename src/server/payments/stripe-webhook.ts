import "server-only"

import type Stripe from "stripe"

import { env } from "@/lib/env"
import { fulfillPayment, releasePayment } from "@/server/services/payments"
import { stripeClient } from "./stripe-provider"

export class InvalidStripeSignature extends Error {}

/** Checks the event really came from Stripe (signed with the endpoint's secret) and parses it. */
export async function verifyStripeEvent(rawBody: string, signature: string | null): Promise<Stripe.Event> {
  if (!env.STRIPE_WEBHOOK_SECRET) throw new Error("STRIPE_WEBHOOK_SECRET isn't set")
  if (!signature) throw new InvalidStripeSignature("Missing Stripe-Signature header")
  try {
    return await stripeClient().webhooks.constructEventAsync(rawBody, signature, env.STRIPE_WEBHOOK_SECRET)
  } catch (error) {
    throw new InvalidStripeSignature(error instanceof Error ? error.message : "Bad signature")
  }
}

/** Our payment behind a Checkout Session (set when the session was created). */
function paymentIdOf(session: Stripe.Checkout.Session) {
  return session.metadata?.paymentId ?? session.client_reference_id ?? null
}

function paymentIntentIdOf(session: Stripe.Checkout.Session) {
  const pi = session.payment_intent
  return typeof pi === "string" ? pi : (pi?.id ?? null)
}

/**
 * What a Stripe event means for an entry fee. Every step is idempotent, so
 * Stripe's retries and duplicate events are safe:
 * - paid (completed, or a delayed payment that succeeded): the player is entered
 *   (or refunded, if the spot is gone by the time the money arrives)
 * - the session expired, or a delayed payment failed: the held spot is released
 */
export async function handleStripeEvent(
  event: Stripe.Event,
  now: Date,
  schedule: (task: () => Promise<unknown>) => void = (task) => void task()
) {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object
      const paymentId = paymentIdOf(session)
      // A delayed payment method completes the session before the money moves; wait for async_payment_succeeded.
      if (!paymentId || session.payment_status === "unpaid") return "ignored"
      const outcome = await fulfillPayment(paymentId, paymentIntentIdOf(session), now, schedule)
      return outcome.kind
    }
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed": {
      const paymentId = paymentIdOf(event.data.object)
      if (!paymentId) return "ignored"
      await releasePayment(paymentId, event.type === "checkout.session.expired" ? "expired" : "failed", now)
      return "released"
    }
    default:
      return "ignored"
  }
}
