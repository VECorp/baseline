"use server"

import { and, eq } from "drizzle-orm"
import { refresh } from "next/cache"
import { after } from "next/server"
import { z } from "zod"

import { db } from "@/lib/db"
import { payments, registrations } from "@/lib/db/schema"
import { ActionError, userAction, verifiedAction } from "@/server/action"
import {
  cancelManualReservation,
  contestMissingPayment,
  markManualPaymentSent,
} from "@/server/services/manual-payments"
import { sendPaymentInstructions } from "@/server/services/payment-emails"
import { sendConfirmation } from "@/server/services/payments"
import { startRegistration } from "@/server/services/registration"
import { MANUAL_METHODS } from "@/lib/payments/manual"

const registerSchema = z.object({
  tournamentId: z.uuid(),
  request: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("solo") }),
    z.object({
      kind: z.literal("team_captain"),
      teamName: z.string().trim().min(2, "Give your team a name").max(30, "Keep it under 30 characters"),
      acceptSoloFill: z.boolean(),
      coverTeam: z.boolean(),
    }),
    z.object({ kind: z.literal("team_join"), inviteCode: z.string().trim().min(6).max(20) }),
  ]),
  /** A paid entry: card checkout, or reserve the spot and pay by Zelle, Venmo, Cash App or PayPal. */
  payWith: z.enum(["checkout", "manual"]).optional(),
})

export const register = verifiedAction(registerSchema, async ({ tournamentId, request, payWith }, { user }) => {
  const outcome = await startRegistration({ userId: user.id, email: user.email }, tournamentId, request, new Date(), {
    payWith,
  })
  if (outcome.status === "confirmed") after(() => sendConfirmation(outcome.registrationId))
  if (outcome.status === "reserved" && !outcome.resumed) after(() => sendPaymentInstructions(outcome.paymentId))
  return outcome
})

/** The player sent their entry fee by Zelle, Venmo, Cash App or PayPal: their spot is held until an admin confirms it. */
export const markPaymentSent = verifiedAction(
  z.object({
    paymentId: z.uuid(),
    method: z.enum(MANUAL_METHODS),
    sentFrom: z
      .string()
      .trim()
      .min(2, "Enter the name on the account you paid from")
      .max(80, "Keep it under 80 characters"),
  }),
  async ({ paymentId, method, sentFrom }, { user }) => {
    const outcome = await markManualPaymentSent(paymentId, user.id, { method, sentFrom }, new Date())
    refresh()
    return outcome
  }
)

/** The player did send a payment the organizers couldn't find: they're asked to check again. */
export const contestPayment = verifiedAction(
  z.object({
    paymentId: z.uuid(),
    method: z.enum(MANUAL_METHODS),
    sentFrom: z
      .string()
      .trim()
      .min(2, "Enter the name on the account you paid from")
      .max(80, "Keep it under 80 characters"),
    note: z.string().trim().max(500, "Keep it under 500 characters").optional(),
  }),
  async ({ paymentId, method, sentFrom, note }, { user }) => {
    const outcome = await contestMissingPayment(
      paymentId,
      user.id,
      { method, sentFrom, note: note || null },
      new Date(),
      after
    )
    refresh()
    return outcome
  }
)

/** The player gives up a spot they reserved before sending the money. */
export const cancelReservation = verifiedAction(z.object({ paymentId: z.uuid() }), async ({ paymentId }, { user }) => {
  await cancelManualReservation(paymentId, user.id, new Date())
  refresh()
  return { paymentId }
})

export type PaymentStatusResult = { status: "pending" | "confirmed" | "failed" | "expired" | "refunded" }

/** Polled by the success page until the webhook (or mock checkout) confirms the payment. */
export const getPaymentStatus = userAction(
  z.object({ paymentId: z.uuid() }),
  async ({ paymentId }, { user }): Promise<PaymentStatusResult> => {
    const [payment] = await db
      .select({ status: payments.status })
      .from(payments)
      .where(and(eq(payments.id, paymentId), eq(payments.payerUserId, user.id)))
      .limit(1)
    if (!payment) throw new ActionError("Payment not found.")
    if (payment.status === "succeeded" || payment.status === "partially_refunded") {
      const [registration] = await db
        .select({ status: registrations.status })
        .from(registrations)
        .where(and(eq(registrations.paymentId, paymentId), eq(registrations.userId, user.id)))
        .limit(1)
      return { status: registration?.status === "refunded" ? "refunded" : "confirmed" }
    }
    if (payment.status === "refunded") return { status: "refunded" }
    if (payment.status === "failed") return { status: "failed" }
    if (payment.status === "expired") return { status: "expired" }
    return { status: "pending" }
  }
)
