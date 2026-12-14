import "server-only"

import { and, eq, inArray } from "drizzle-orm"

import { db } from "@/lib/db"
import { payments, refunds, registrations, tournaments, user } from "@/lib/db/schema"
import type { ManualMethod } from "@/lib/payments/manual"
import { ActionError } from "@/server/errors"
import { notify } from "./notify"
import { lapsedSeatProblem, paidByHand, refundNotice, sendConfirmation } from "./payments"
import { sendPaymentContested, sendPaymentNotReceived } from "./payment-emails"
import { releasePendingRegistration } from "./registration"
import { fillOpenSpots } from "./waitlist"

// Entry fees paid by Zelle, Venmo, Cash App or PayPal: the player reserves a spot, sends the
// money and says so; an admin checks it arrived and confirms (fulfillPayment
// with a review), declines it, or lets the player in free.

export type SentOutcome =
  /** The spot is held until an admin confirms or declines the payment. */
  | { kind: "held" }
  /** The hold had run out and the spot was taken; an admin still checks the payment, then sends it back. */
  | { kind: "spot_gone" }

type Schedule = (task: () => Promise<unknown>) => void
const runNow: Schedule = (task) => void task()

/**
 * The player says they've sent a Zelle, Venmo, Cash App or PayPal payment, and from which
 * account, so an admin can find it. Their spot is then held until an admin
 * confirms or declines it. If the hold had already run out, the spot is taken
 * back when there's still room; otherwise the payment still goes to the admin,
 * since the money may be on its way.
 */
export async function markManualPaymentSent(
  paymentId: string,
  userId: string,
  input: { method: ManualMethod; sentFrom: string },
  now: Date
): Promise<SentOutcome> {
  return recordSent(paymentId, userId, { ...input, contest: null }, now)
}

/**
 * The player says they did send a payment the organizers couldn't find, with
 * a note for them. It goes back to Payments to confirm (their spot is taken
 * back if there's still room) and every admin is told, in Baseline and by
 * email.
 */
export async function contestMissingPayment(
  paymentId: string,
  userId: string,
  input: { method: ManualMethod; sentFrom: string; note: string | null },
  now: Date,
  schedule: Schedule = runNow
): Promise<SentOutcome> {
  const outcome = await recordSent(paymentId, userId, { ...input, contest: { note: input.note } }, now)
  schedule(() => sendPaymentContested(paymentId))
  return outcome
}

async function recordSent(
  paymentId: string,
  userId: string,
  input: { method: ManualMethod; sentFrom: string; contest: { note: string | null } | null },
  now: Date
): Promise<SentOutcome> {
  return db.transaction(async (tx) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update").limit(1)
    if (!payment || payment.payerUserId !== userId || payment.provider !== "manual") {
      throw new ActionError("Payment not found.")
    }
    if (input.contest ? payment.status !== "failed" : payment.status === "failed") {
      throw new ActionError(
        input.contest
          ? "The organizers haven't marked this payment as not received."
          : "The organizers couldn't find this payment. Tap I did send it to ask them to check again."
      )
    }
    if (payment.status !== "pending" && payment.status !== "expired" && payment.status !== "failed") {
      throw new ActionError("Your payment was already confirmed.")
    }
    const [t] = await tx
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, payment.tournamentId))
      .for("update")
      .limit(1)
    const regs = await tx.select().from(registrations).where(eq(registrations.paymentId, paymentId))

    // It no longer expires: an admin confirms or declines it.
    await tx
      .update(payments)
      .set({
        status: "pending",
        method: input.method,
        sentFrom: input.sentFrom,
        // Asking again puts it back at the end of the line.
        sentAt: input.contest ? now : (payment.sentAt ?? now),
        expiresAt: null,
        ...(input.contest ? { payerNote: input.contest.note } : {}),
      })
      .where(eq(payments.id, paymentId))

    const held =
      regs.length > 0 &&
      regs.every((r) => r.status === "pending" && (r.holdExpiresAt === null || r.holdExpiresAt > now))
    if (held || !(await lapsedSeatProblem(tx, t, payment.purpose, regs, now))) {
      await tx
        .update(registrations)
        .set({ status: "pending", holdExpiresAt: null, canceledAt: null })
        .where(and(eq(registrations.paymentId, paymentId), inArray(registrations.status, ["pending", "canceled"])))
      return { kind: "held" }
    }
    // The spot is gone. The payment stays for an admin, who confirms it (and sends it back) or declines it.
    for (const r of regs) {
      if (r.status === "pending") await releasePendingRegistration(tx, r.id, null, "expired", now)
    }
    return { kind: "spot_gone" }
  })
}

/** The player gives up a reserved spot before sending the money. */
export async function cancelManualReservation(paymentId: string, userId: string, now: Date) {
  const tournamentId = await db.transaction(async (tx) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update").limit(1)
    if (!payment || payment.payerUserId !== userId || payment.provider !== "manual") {
      throw new ActionError("Payment not found.")
    }
    if (payment.status !== "pending") throw new ActionError("This reservation isn't active anymore.")
    if (payment.sentAt) {
      throw new ActionError(
        "You told us you sent the money, so the organizers need to check it first. Reply to your reservation email to cancel."
      )
    }
    const regs = await tx
      .select({ id: registrations.id })
      .from(registrations)
      .where(and(eq(registrations.paymentId, paymentId), eq(registrations.status, "pending")))
    for (const r of regs) await releasePendingRegistration(tx, r.id, paymentId, "expired", now)
    await tx.update(payments).set({ status: "expired" }).where(eq(payments.id, paymentId))
    return payment.tournamentId
  })
  // Their spot goes to the next person on the wait list.
  await fillOpenSpots(tournamentId, now)
}

/**
 * An admin couldn't find the money for one of a tournament's payments: the
 * spot is released, and the player is told why.
 */
export async function declineManualPayment(
  tournamentId: string,
  paymentId: string,
  review: { actorId: string; note: string | null },
  now: Date,
  schedule: Schedule = runNow
) {
  await db.transaction(async (tx) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update").limit(1)
    if (!payment || payment.tournamentId !== tournamentId || payment.provider !== "manual") {
      throw new ActionError("Payment not found.")
    }
    if (payment.status !== "pending") {
      throw new ActionError(
        payment.status === "expired" || payment.status === "failed"
          ? "This reservation was already released."
          : "This payment was already confirmed. Refund it from the tournament's registrations instead."
      )
    }
    const regs = await tx
      .select({ id: registrations.id })
      .from(registrations)
      .where(and(eq(registrations.paymentId, paymentId), eq(registrations.status, "pending")))
    for (const r of regs) await releasePendingRegistration(tx, r.id, null, "failed", now)
    await tx
      .update(payments)
      .set({ status: "failed", reviewedBy: review.actorId, reviewedAt: now, reviewNote: review.note })
      .where(eq(payments.id, paymentId))
  })
  // Their spot goes to the next person on the wait list.
  await fillOpenSpots(tournamentId, now)
  schedule(() => sendPaymentNotReceived(paymentId, review.note))
}

/**
 * An admin lets a player in free instead of waiting for their payment: the fee
 * is waived and they're registered right away (and told). Only for entry fees
 * still being paid; money that was paid is refunded instead. A captain's own
 * spot is waived, so teammates still pay for theirs.
 */
export async function waiveEntryFee(
  tournamentId: string,
  paymentId: string,
  actorId: string,
  now: Date,
  schedule: Schedule = runNow
) {
  const confirmed = await db.transaction(async (tx) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update").limit(1)
    if (!payment || payment.tournamentId !== tournamentId) throw new ActionError("Payment not found.")
    if (payment.status !== "pending") {
      throw new ActionError(
        payment.status === "waived"
          ? "Their entry fee was already waived."
          : payment.status === "failed" || payment.status === "expired"
            ? "This reservation was already released. Add them from the tournament's registrations instead."
            : "This payment was already confirmed. Refund it from the tournament's registrations instead."
      )
    }
    const [t] = await tx
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, payment.tournamentId))
      .for("update")
      .limit(1)
    if (t.status === "canceled" || t.status === "completed") {
      throw new ActionError(`This tournament is ${t.status === "canceled" ? "canceled" : "over"}.`)
    }
    const regs = await tx.select().from(registrations).where(eq(registrations.paymentId, paymentId))
    const held =
      regs.length > 0 &&
      regs.every((r) => r.status === "pending" && (r.holdExpiresAt === null || r.holdExpiresAt > now))
    const problem = held ? null : await lapsedSeatProblem(tx, t, payment.purpose, regs, now)
    if (problem) {
      throw new ActionError(
        problem === "full"
          ? "Their spot was taken while they paid, and the tournament is full now."
          : problem === "duplicate"
            ? "They registered again. Accept that registration instead."
            : "Their spot can't be taken back anymore. Add them from the tournament's registrations instead."
      )
    }
    const ids = await tx
      .update(registrations)
      .set({ status: "confirmed", confirmedAt: now, canceledAt: null, holdExpiresAt: null, amountCents: 0 })
      .where(and(eq(registrations.paymentId, paymentId), inArray(registrations.status, ["pending", "canceled"])))
      .returning({ id: registrations.id })
    await tx
      .update(payments)
      .set({ status: "waived", reviewedBy: actorId, reviewedAt: now, expiresAt: null })
      .where(eq(payments.id, paymentId))
    return ids.map((r) => r.id)
  })
  for (const id of confirmed) schedule(() => sendConfirmation(id))
  return { registrationIds: confirmed }
}

/**
 * An admin sent back money paid by hand that one of a tournament's players
 * was owed (e.g. after a cancellation).
 */
export async function markRefundSent(tournamentId: string, refundId: string, schedule: Schedule = runNow) {
  const [owed] = await db
    .select({ refund: refunds, provider: payments.provider, method: payments.method })
    .from(refunds)
    .innerJoin(payments, eq(payments.id, refunds.paymentId))
    .where(and(eq(refunds.id, refundId), eq(payments.tournamentId, tournamentId)))
    .limit(1)
  if (!owed || !paidByHand(owed.provider) || !owed.method) throw new ActionError("Refund not found.")
  const [sent] = await db
    .update(refunds)
    .set({ status: "succeeded" })
    .where(and(eq(refunds.id, refundId), eq(refunds.status, "pending")))
    .returning({ id: refunds.id })
  if (!sent) throw new ActionError("That refund was already marked sent.")
  const method = owed.method
  schedule(async () => {
    const [row] = await db
      .select({
        userId: user.id,
        email: user.email,
        name: user.name,
        tournament: { name: tournaments.name, slug: tournaments.slug },
      })
      .from(payments)
      .innerJoin(user, eq(user.id, payments.payerUserId))
      .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
      .where(eq(payments.id, owed.refund.paymentId))
      .limit(1)
    if (row) {
      await notify(refundNotice(row, row.tournament, owed.refund.amountCents, null, { method, state: "sent" }))
    }
  })
}
