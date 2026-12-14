import "server-only"

import Stripe from "stripe"

import { env } from "@/lib/env"
import type { CheckoutRequest, CheckoutSession, PaymentProvider, RefundRequest, RefundResult } from "./provider"

/** Stripe accepts a Checkout Session expiry 30 minutes to 24 hours out. */
const MIN_EXPIRY_MS = 30 * 60_000 + 30_000
const MAX_EXPIRY_MS = 24 * 60 * 60_000 - 60_000

/** Tags Baseline Tour's sessions in the Stripe Dashboard (letters suffix per Stripe's convention). */
const INTEGRATION_ID = "baseline-tour-entry-fee-qkvrtmwz"

let client: Stripe | undefined

/** The Stripe client, made once. Uses the SDK's pinned API version. */
export function stripeClient() {
  if (!env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY isn't set")
  client ??= new Stripe(env.STRIPE_SECRET_KEY, { appInfo: { name: "Baseline Tour" } })
  return client
}

/**
 * Card payments through Stripe Checkout (Stripe-hosted page). The player is
 * entered once Stripe's webhook says the payment went through (see
 * ./stripe-webhook.ts); the success page only shows where things stand.
 */
export class StripePaymentProvider implements PaymentProvider {
  readonly name = "stripe" as const

  async createCheckout(request: CheckoutRequest): Promise<CheckoutSession> {
    const now = Date.now()
    const expiresAt = Math.min(Math.max(request.expiresAt.getTime(), now + MIN_EXPIRY_MS), now + MAX_EXPIRY_MS)
    const session = await stripeClient().checkout.sessions.create(
      {
        mode: "payment",
        line_items: [
          {
            quantity: request.quantity,
            price_data: {
              currency: "usd",
              unit_amount: request.unitAmountCents,
              product_data: { name: request.itemName, description: request.itemDescription },
            },
          },
        ],
        customer_email: request.customerEmail,
        client_reference_id: request.paymentId,
        metadata: { paymentId: request.paymentId, tournamentId: request.tournamentId },
        payment_intent_data: { metadata: { paymentId: request.paymentId, tournamentId: request.tournamentId } },
        success_url: request.successUrl,
        cancel_url: request.cancelUrl,
        expires_at: Math.floor(expiresAt / 1000),
        integration_identifier: INTEGRATION_ID,
      },
      // One session per payment, even if the request is retried.
      { idempotencyKey: `checkout_${request.paymentId}` }
    )
    if (!session.url) throw new Error("Stripe returned a Checkout Session without a URL")
    return { providerSessionId: session.id, url: session.url }
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    const paymentIntent = request.providerPaymentId ?? (await paymentIntentOf(request.providerSessionId))
    if (!paymentIntent) throw new Error(`No Stripe payment to refund for payment ${request.paymentId}`)
    const refund = await stripeClient().refunds.create(
      {
        payment_intent: paymentIntent,
        amount: request.amountCents,
        metadata: { paymentId: request.paymentId, ...(request.reason ? { reason: request.reason.slice(0, 500) } : {}) },
      },
      { idempotencyKey: request.idempotencyKey }
    )
    const status =
      refund.status === "succeeded"
        ? "succeeded"
        : refund.status === "failed" || refund.status === "canceled"
          ? "failed"
          : "pending"
    return { providerRefundId: refund.id, status }
  }
}

async function paymentIntentOf(sessionId: string | null) {
  if (!sessionId) return null
  const session = await stripeClient().checkout.sessions.retrieve(sessionId)
  return typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null)
}
