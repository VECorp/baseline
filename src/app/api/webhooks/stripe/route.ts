import { after } from "next/server"

import { env } from "@/lib/env"
import { handleStripeEvent, InvalidStripeSignature, verifyStripeEvent } from "@/server/payments/stripe-webhook"

/**
 * Stripe's webhook (Developers > Webhooks, endpoint https://<site>/api/webhooks/stripe),
 * listening for checkout.session.completed, checkout.session.async_payment_succeeded,
 * checkout.session.async_payment_failed and checkout.session.expired. Players are
 * entered here, never from the success page they may not come back to.
 */
export async function POST(request: Request) {
  if (env.PAYMENTS_PROVIDER !== "stripe") return new Response("Stripe isn't set up", { status: 404 })
  // The signature covers the exact bytes Stripe sent, so read the raw body.
  const body = await request.text()
  let event
  try {
    event = await verifyStripeEvent(body, request.headers.get("stripe-signature"))
  } catch (error) {
    if (error instanceof InvalidStripeSignature) return new Response("Invalid signature", { status: 400 })
    throw error
  }
  // A thrown error answers 500, so Stripe retries later.
  const result = await handleStripeEvent(event, new Date(), after)
  return Response.json({ received: true, result })
}
