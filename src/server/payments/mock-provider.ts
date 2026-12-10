import "server-only"

import { env, isProduction } from "@/lib/env"
import type { CheckoutRequest, CheckoutSession, PaymentProvider, RefundRequest, RefundResult } from "./provider"

/**
 * A local stand-in for a real payment provider, for development and tests. The
 * "checkout" is a dev-only page (/dev/checkout/[sessionId]) whose Pay button
 * runs the same fulfillment code a provider's webhook would. Never used in production.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock" as const

  constructor() {
    if (isProduction) throw new Error("The mock payment provider can't be used in production")
  }

  async createCheckout(request: CheckoutRequest): Promise<CheckoutSession> {
    const providerSessionId = mockSessionId(request.paymentId)
    return { providerSessionId, url: `${env.APP_URL}/dev/checkout/${providerSessionId}` }
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    return { providerRefundId: `mock_re_${request.idempotencyKey}`, status: "succeeded" }
  }
}

export function mockSessionId(paymentId: string) {
  return `mock_cs_${paymentId}`
}
