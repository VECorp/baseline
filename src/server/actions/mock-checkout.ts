"use server"

import { eq } from "drizzle-orm"
import type { Route } from "next"
import { redirect } from "next/navigation"
import { after } from "next/server"

import { db } from "@/lib/db"
import { payments, tournaments } from "@/lib/db/schema"
import { env, isProduction } from "@/lib/env"
import { fulfillPayment } from "@/server/services/payments"

/** Dev-only stand-in for a provider's checkout (see MockPaymentProvider). */
async function loadSession(sessionId: string) {
  if (isProduction || env.PAYMENTS_PROVIDER !== "mock") throw new Error("Mock checkout is disabled")
  const [row] = await db
    .select({ paymentId: payments.id, status: payments.status, slug: tournaments.slug })
    .from(payments)
    .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
    .where(eq(payments.providerSessionId, sessionId))
    .limit(1)
  if (!row) throw new Error("Unknown checkout session")
  return row
}

export async function mockPay(sessionId: string) {
  const session = await loadSession(sessionId)
  // The same code path a provider's "payment completed" webhook runs.
  await fulfillPayment(session.paymentId, `mock_pi_${session.paymentId}`, new Date(), after)
  redirect(`/tournaments/${session.slug}/register/success?payment=${session.paymentId}` as Route)
}

export async function mockCancel(sessionId: string) {
  const session = await loadSession(sessionId)
  redirect(`/tournaments/${session.slug}/register?canceled=1` as Route)
}
