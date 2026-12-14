import "server-only"

import { env } from "@/lib/env"
import { MockPaymentProvider } from "./mock-provider"
import { StripePaymentProvider } from "./stripe-provider"

export type CheckoutRequest = {
  paymentId: string
  tournamentId: string
  /** Line item shown on the checkout page, e.g. "Friday Night 3v3 entry". */
  itemName: string
  itemDescription: string
  unitAmountCents: number
  quantity: number
  customerEmail: string
  successUrl: string
  cancelUrl: string
  /** When the seat hold ends; checkout can't be completed after this. */
  expiresAt: Date
}

export type CheckoutSession = { providerSessionId: string; url: string }

export type RefundRequest = {
  paymentId: string
  providerPaymentId: string | null
  providerSessionId: string | null
  amountCents: number
  /** Unique per refund attempt, so retries never refund twice. */
  idempotencyKey: string
  reason?: string
}

export type RefundResult = { providerRefundId: string; status: "succeeded" | "pending" | "failed" }

/** Card checkout providers: Stripe, and the local test checkout. */
export type ProviderName = "stripe" | "mock"

export interface PaymentProvider {
  readonly name: ProviderName
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession>
  refund(request: RefundRequest): Promise<RefundResult>
}

/**
 * Whether players can pay by card through a checkout: Stripe (PAYMENTS_PROVIDER=stripe),
 * or the test checkout in development. With none, entry fees are paid by Zelle, Venmo,
 * Cash App or PayPal, when an admin turns those on (see ./options.ts).
 */
export function checkoutEnabled() {
  return env.PAYMENTS_PROVIDER !== "none"
}

/** Whether the checkout is the local test one (development and tests), not real card payments. */
export function testCheckout() {
  return env.PAYMENTS_PROVIDER === "mock"
}

let mock: MockPaymentProvider | undefined
let stripe: StripePaymentProvider | undefined

/** The provider new checkouts go through. */
export function getPaymentProvider(): PaymentProvider {
  if (env.PAYMENTS_PROVIDER === "none") throw new Error("Payments are turned off (PAYMENTS_PROVIDER=none)")
  return providerFor(env.PAYMENTS_PROVIDER)
}

/**
 * The provider that took an existing payment, for refunds. A refund always goes
 * back through the provider that was charged, whatever new checkouts use now.
 */
export function providerFor(name: string): PaymentProvider {
  if (name === "stripe") {
    stripe ??= new StripePaymentProvider()
    return stripe
  }
  if (name === "mock") {
    mock ??= new MockPaymentProvider()
    return mock
  }
  throw new Error(`Payments taken by "${name}" can't be refunded here`)
}
