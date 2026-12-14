"use server"

import { refresh } from "next/cache"
import { after } from "next/server"
import { z } from "zod"

import { tournamentAction } from "@/server/action"
import { declineManualPayment, markRefundSent, waiveEntryFee } from "@/server/services/manual-payments"
import { fulfillPayment } from "@/server/services/payments"
import { MANUAL_METHODS } from "@/lib/payments/manual"

// Entry fees are paid to Baseline, so only its admins handle them (for now).

/**
 * The admin found a player's Zelle, Venmo, Cash App or PayPal payment: they're registered (and
 * emailed). If their spot can't be kept, the payment goes to Refunds to send.
 */
export const adminConfirmPayment = tournamentAction(
  z.object({ paymentId: z.uuid(), method: z.enum(MANUAL_METHODS).nullable().default(null) }),
  { key: "paymentId", need: "admin" },
  async ({ paymentId, method }, { user, tournament }) => {
    const outcome = await fulfillPayment(paymentId, null, new Date(), after, {
      tournamentId: tournament.id,
      actorId: user.id,
      method,
    })
    refresh()
    return outcome
  }
)

/** The admin couldn't find a player's payment: their spot is released and they're told. */
export const adminDeclinePayment = tournamentAction(
  z.object({ paymentId: z.uuid(), note: z.string().trim().max(300).optional() }),
  { key: "paymentId", need: "admin" },
  async ({ paymentId, note }, { user, tournament }) => {
    await declineManualPayment(tournament.id, paymentId, { actorId: user.id, note: note || null }, new Date(), after)
    refresh()
    return { paymentId }
  }
)

/** The admin sent back a refund that was owed by Zelle, Venmo, Cash App, PayPal or cash. The player is told. */
export const adminMarkRefundSent = tournamentAction(
  z.object({ refundId: z.uuid() }),
  { key: "refundId", need: "admin" },
  async ({ refundId }, { tournament }) => {
    await markRefundSent(tournament.id, refundId, after)
    refresh()
    return { refundId }
  }
)

/** The admin lets a player in free instead of waiting for their payment. */
export const adminWaiveFee = tournamentAction(
  z.object({ paymentId: z.uuid() }),
  { key: "paymentId", need: "admin" },
  async ({ paymentId }, { user, tournament }) => {
    const result = await waiveEntryFee(tournament.id, paymentId, user.id, new Date(), after)
    refresh()
    return result
  }
)
