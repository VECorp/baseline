import "server-only"

import { and, count, eq, inArray, notInArray, sql } from "drizzle-orm"

import {
  RefundEmail,
  RegistrationConfirmedEmail,
  TournamentCanceledEmail,
  type ByHandRefund,
} from "@/emails/registration-emails"
import { db, type Executor } from "@/lib/db"
import {
  BY_HAND_PROVIDERS,
  payments,
  playerProfiles,
  refunds,
  registrations,
  teams,
  tournaments,
  user,
  type PaymentProviderName,
  type PaymentPurpose,
  type ProfileSnapshot,
} from "@/lib/db/schema"
import { env } from "@/lib/env"
import { formatDateTime, formatMoney } from "@/lib/format"
import { METHOD_PHRASE, type ManualMethod, type PaymentMethod } from "@/lib/payments/manual"
import { formatLabel } from "@/lib/tournaments/labels"
import { canFit } from "@/lib/tournaments/registration-state"
import { ActionError, NOT_FOUND } from "@/server/errors"
import { loadPaymentOptions, takesEntryFees } from "@/server/payments/options"
import { providerFor } from "@/server/payments/provider"
import { getAppTimezone } from "@/server/queries/settings"
import { removeRegistrationFromBrackets } from "./bracket-admin"
import { rebuildTournamentDerived } from "./derived"
import { notify, type Notice } from "./notify"
import { sendReservationReleased } from "./payment-emails"
import { deleteTeamIfEmpty, releasePendingRegistration, unclaimedPrepaidSeats } from "./registration"
import { activeRegistration, getOccupancy } from "./tournaments"
import { fillAllOpenSpots, fillOpenSpots } from "./waitlist"

export type RefundReason = "full" | "closed" | "canceled" | "finished" | "expired" | "duplicate" | "waived"

export type FulfillOutcome =
  | { kind: "already" }
  | { kind: "confirmed"; registrationIds: string[] }
  | { kind: "refund_needed"; reason: RefundReason }
  | { kind: "unknown_payment" }

const REFUND_REASONS: Record<RefundReason, string> = {
  full: "The tournament filled up before your payment was confirmed.",
  canceled: "The tournament was canceled.",
  closed: "Registration closed before your payment was confirmed.",
  finished: "The tournament was already over when your payment was confirmed.",
  expired: "Your reserved spot expired before your payment was confirmed. You can register again.",
  duplicate: "You already have another registration for this tournament.",
  waived: "The organizers had already let you in free, so you don't owe anything.",
}

/** An admin confirming that a Zelle, Venmo, Cash App or PayPal payment arrived (manual payments only). */
export type PaymentReview = {
  /** The tournament they were checked to manage: the payment must be one of its. */
  tournamentId: string
  actorId: string
  /** How they paid, when the player didn't say (they never tapped "I've sent it"). */
  method: ManualMethod | null
}

/**
 * Marks a payment as paid and confirms its registration(s). Idempotent: safe to
 * run again for duplicate or late webhooks. A payment that arrives after its
 * seat hold expired is still honored if there's room; otherwise it's refunded.
 * Manual payments (Zelle, PayPal) are only fulfilled by an admin's review.
 */
export async function fulfillPayment(
  paymentId: string,
  providerPaymentId: string | null,
  now: Date,
  /** Defers follow-up work (emails) until after the response, e.g. Next's `after`. */
  schedule: (task: () => Promise<unknown>) => void = (task) => void task(),
  review?: PaymentReview
): Promise<FulfillOutcome> {
  const outcome = await db.transaction(async (tx): Promise<FulfillOutcome> => {
    const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update").limit(1)
    if (!payment || (review && payment.tournamentId !== review.tournamentId)) return { kind: "unknown_payment" }
    if (payment.status === "succeeded" || payment.status === "partially_refunded" || payment.status === "refunded")
      return { kind: "already" }
    const manual = payment.provider === "manual"
    if (manual !== Boolean(review)) {
      throw new Error(manual ? "Manual payments are confirmed by an admin" : "Only manual payments are reviewed")
    }
    if (manual && payment.status !== "pending") {
      throw new ActionError(
        payment.status === "waived"
          ? "Their entry fee was already waived."
          : "This reservation was already released. If they did pay, add them from the tournament's registrations."
      )
    }
    const method = manual ? (payment.method ?? review?.method ?? null) : null
    if (manual && !method) throw new ActionError("Choose how they paid.", { method: ["Choose how they paid"] })

    const [t] = await tx
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, payment.tournamentId))
      .for("update")
      .limit(1)
    const regs = await tx.select().from(registrations).where(eq(registrations.paymentId, paymentId))
    // An admin let them in free while a card checkout was still open: the money goes back.
    const waived = payment.status === "waived"
    // Late: the seat hold lapsed before this payment was processed, even if the expiry sweep hasn't
    // marked it yet. Someone else may have the seat by now, so it must fit again.
    const late =
      payment.status !== "pending" ||
      regs.some((r) => r.status !== "pending" || (r.holdExpiresAt !== null && r.holdExpiresAt <= now))

    await tx
      .update(payments)
      .set({
        status: "succeeded",
        succeededAt: now,
        providerPaymentId: providerPaymentId ?? payment.providerPaymentId,
        ...(review ? { method, reviewedBy: review.actorId, reviewedAt: now } : {}),
      })
      .where(eq(payments.id, paymentId))

    if (waived) return { kind: "refund_needed", reason: "waived" }
    if (t.status === "canceled") return { kind: "refund_needed", reason: "canceled" }
    if (t.status === "completed") return { kind: "refund_needed", reason: "finished" }
    if (late) {
      // The hold lapsed: only honor it if the tournament still has room and is still taking players.
      const problem = await lapsedSeatProblem(tx, t, payment.purpose, regs, now)
      if (problem) return { kind: "refund_needed", reason: problem }
    }

    const confirmedIds: string[] = []
    for (const registration of regs) {
      const [updated] = await tx
        .update(registrations)
        .set({ status: "confirmed", confirmedAt: now, canceledAt: null, holdExpiresAt: null })
        .where(and(eq(registrations.id, registration.id), inArray(registrations.status, ["pending", "canceled"])))
        .returning({ id: registrations.id })
      if (updated) confirmedIds.push(updated.id)
    }
    if (payment.purpose.kind === "team_captain" && payment.purpose.coverTeam && regs[0]?.teamId) {
      await tx
        .update(teams)
        .set({ prepaidSeats: payment.seats - 1 })
        .where(eq(teams.id, regs[0].teamId))
    }
    return { kind: "confirmed", registrationIds: confirmedIds }
  })

  if (outcome.kind === "confirmed") {
    for (const id of outcome.registrationIds) schedule(() => sendConfirmation(id))
  }
  if (outcome.kind === "refund_needed") {
    await refundWholePayment(
      paymentId,
      { reason: REFUND_REASONS[outcome.reason], actorId: review?.actorId ?? null },
      // They were let in free, so they keep their spot; only the money goes back.
      { keepRegistrations: outcome.reason === "waived" }
    )
  }
  return outcome
}

/**
 * Why seats whose hold ran out can't be taken back, or null if they can: the
 * tournament still takes players, has room, and they haven't registered again.
 */
export async function lapsedSeatProblem(
  tx: Executor,
  t: typeof tournaments.$inferSelect,
  purpose: PaymentPurpose,
  regs: { id: string; userId: string; teamId: string | null }[],
  now: Date
): Promise<RefundReason | null> {
  if (t.status !== "published") return "closed"
  const occupancy = await getOccupancy(tx, t.id, now)
  const kind = purpose.kind === "team_captain" ? "team" : "player"
  if (!canFit(kind, { maxEntries: t.maxEntries, teamSize: t.rules.teamSize }, occupancy)) return "full"
  // A captain's team is dissolved when the hold lapses; they'll need to start over.
  if (purpose.kind === "team_captain" && !regs[0]?.teamId) return "expired"
  // Someone else may have taken the open spot on the team they were joining.
  if (purpose.kind === "team_join") {
    const teamId = regs[0]?.teamId
    if (!teamId) return "expired"
    const [members] = await tx
      .select({ n: count() })
      .from(registrations)
      .where(
        and(
          eq(registrations.teamId, teamId),
          activeRegistration(now),
          notInArray(
            registrations.id,
            regs.map((r) => r.id)
          )
        )
      )
    if (members.n + regs.length > t.rules.teamSize) return "full"
  }
  // They may have registered again (a new checkout) after this one lapsed.
  for (const registration of regs) {
    const [other] = await tx
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(
          eq(registrations.tournamentId, t.id),
          eq(registrations.userId, registration.userId),
          activeRegistration(now),
          sql`${registrations.id} <> ${registration.id}`
        )
      )
      .limit(1)
    if (other) return "duplicate"
  }
  return null
}

/** Checkout expired or failed: release the held seat. Returns whether anything was still held. */
export async function releasePayment(paymentId: string, status: "expired" | "failed", now: Date) {
  const tournamentId = await db.transaction(async (tx) => {
    const [payment] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update").limit(1)
    if (!payment || payment.status !== "pending") return null
    const regs = await tx
      .select({ id: registrations.id })
      .from(registrations)
      .where(and(eq(registrations.paymentId, paymentId), eq(registrations.status, "pending")))
    for (const r of regs) await releasePendingRegistration(tx, r.id, paymentId, status, now)
    await tx.update(payments).set({ status }).where(eq(payments.id, paymentId))
    return payment.tournamentId
  })
  if (!tournamentId) return false
  // The freed spot goes to the next person on the wait list.
  await fillOpenSpots(tournamentId, now)
  return true
}

/**
 * Housekeeping: release every hold whose time is up (run from cron / lazily).
 * A player who reserved a spot to pay by Zelle, Venmo, Cash App or PayPal is told it was released.
 */
export async function releaseExpiredHolds(
  now: Date,
  schedule: (task: () => Promise<unknown>) => void = (task) => void task()
) {
  const expired = await db
    .select({ paymentId: payments.id, provider: payments.provider })
    .from(payments)
    .where(and(eq(payments.status, "pending"), sql`${payments.expiresAt} < ${now}`))
    .limit(200)
  for (const p of expired) {
    const released = await releasePayment(p.paymentId, "expired", now)
    if (released && p.provider === "manual") schedule(() => sendReservationReleased(p.paymentId))
  }
  // Offers nobody took in time move on to the next person.
  await fillAllOpenSpots(now)
  return expired.length
}

type RefundOptions = { reason: string | null; actorId: string | null }

/** Money paid by hand (Zelle, Venmo, Cash App, PayPal, cash) that people send back themselves; the app can't move it. */
export function paidByHand(provider: PaymentProviderName) {
  return BY_HAND_PROVIDERS.includes(provider)
}

/**
 * Refunds part of a payment and records it. Returns the refunded amount.
 * Card payments go back through their provider. Money paid by hand is sent
 * back by an admin: `byHand: "recorded"` when they already have (the refund
 * dialog), `"owed"` when the app decided on it (a cancellation). An owed
 * refund counts as refunded right away and waits in Refunds to send until an
 * admin marks it sent.
 */
async function refundPaymentAmount(
  paymentId: string,
  amountCents: number,
  registrationId: string | null,
  opts: RefundOptions & { byHand: "recorded" | "owed" }
) {
  if (amountCents <= 0) return 0
  const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1)
  if (!payment) throw new ActionError("Payment not found.")
  const remaining = payment.amountCents - payment.refundedCents
  const amount = Math.min(amountCents, remaining)
  if (amount <= 0) return 0

  if (paidByHand(payment.provider)) {
    await db.transaction(async (tx) => {
      await tx.insert(refunds).values({
        paymentId,
        registrationId,
        amountCents: amount,
        reason: opts.reason,
        createdBy: opts.actorId,
        status: opts.byHand === "owed" ? "pending" : "succeeded",
      })
      await applyRefundToPayment(tx, paymentId, amount)
    })
    return amount
  }

  const [refund] = await db
    .insert(refunds)
    .values({ paymentId, registrationId, amountCents: amount, reason: opts.reason, createdBy: opts.actorId })
    .returning({ id: refunds.id })

  try {
    const result = await providerFor(payment.provider).refund({
      paymentId,
      providerPaymentId: payment.providerPaymentId,
      providerSessionId: payment.providerSessionId,
      amountCents: amount,
      idempotencyKey: refund.id,
      reason: opts.reason ?? undefined,
    })
    await db.transaction(async (tx) => {
      await tx
        .update(refunds)
        .set({ status: result.status, providerRefundId: result.providerRefundId })
        .where(eq(refunds.id, refund.id))
      if (result.status !== "failed") await applyRefundToPayment(tx, paymentId, amount)
    })
    if (result.status === "failed")
      throw new ActionError("The payment provider declined the refund. Try again, or refund it by hand.")
    return amount
  } catch (error) {
    await db.update(refunds).set({ status: "failed" }).where(eq(refunds.id, refund.id))
    if (error instanceof ActionError) throw error
    console.error("[refund] Provider error", error)
    throw new ActionError("The refund couldn't be processed right now. Please try again.")
  }
}

async function applyRefundToPayment(tx: Executor, paymentId: string, amount: number) {
  await tx
    .update(payments)
    .set({
      refundedCents: sql`${payments.refundedCents} + ${amount}`,
      status: sql`case when ${payments.refundedCents} + ${amount} >= ${payments.amountCents} then 'refunded'::payment_status else 'partially_refunded'::payment_status end`,
    })
    .where(eq(payments.id, paymentId))
}

/**
 * Refunds whatever is left on a payment and cancels its registrations (e.g. the
 * tournament filled up). Money paid by hand becomes a refund an admin owes.
 */
export async function refundWholePayment(
  paymentId: string,
  opts: RefundOptions,
  { keepRegistrations = false }: { keepRegistrations?: boolean } = {}
) {
  const [payment] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1)
  if (!payment) return
  const refunded = await refundPaymentAmount(paymentId, payment.amountCents - payment.refundedCents, null, {
    ...opts,
    byHand: "owed",
  })
  if (!keepRegistrations) {
    const regs = await db
      .update(registrations)
      .set({
        status: "refunded",
        refundedCents: registrations.amountCents,
        canceledAt: new Date(),
        holdExpiresAt: null,
      })
      .where(
        and(eq(registrations.paymentId, paymentId), inArray(registrations.status, ["pending", "confirmed", "canceled"]))
      )
      .returning({ id: registrations.id, teamId: registrations.teamId, userId: registrations.userId })
    for (const r of regs) if (r.teamId) await deleteTeamIfEmpty(db, r.teamId)
    if (regs.length) await fillOpenSpots(payment.tournamentId, new Date())
  }
  if (refunded > 0) {
    const [payer] = await db
      .select({
        userId: user.id,
        email: user.email,
        name: user.name,
        tournament: { name: tournaments.name, slug: tournaments.slug },
      })
      .from(payments)
      .innerJoin(user, eq(user.id, payments.payerUserId))
      .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
      .where(eq(payments.id, paymentId))
      .limit(1)
    if (payer) await notify(refundNotice(payer, payer.tournament, refunded, opts.reason, byHandRefund(payment, "owed")))
  }
}

/** How a refund describes money going back by hand; null for a card refund. */
export function byHandRefund(
  payment: { provider: PaymentProviderName; method: PaymentMethod | null },
  state: "owed" | "sent"
): ByHandRefund | null {
  return paidByHand(payment.provider) && payment.method ? { method: payment.method, state } : null
}

/** A refund, in the payer's notifications and by email. */
export function refundNotice(
  to: { userId: string; email: string; name: string },
  tournament: { name: string; slug: string },
  amountCents: number,
  reason: string | null,
  byHand: ByHandRefund | null
): Notice {
  const amount = formatMoney(amountCents)
  const line = !byHand
    ? `We've refunded ${amount} to your original payment method.`
    : byHand.method === "cash"
      ? byHand.state === "owed"
        ? `The organizers will give you back your ${amount} in cash.`
        : `The organizers gave you back your ${amount} in cash.`
      : byHand.state === "owed"
        ? `The organizers will send your ${amount} back ${METHOD_PHRASE[byHand.method]}.`
        : `The organizers sent your ${amount} back ${METHOD_PHRASE[byHand.method]}.`
  return {
    userId: to.userId,
    kind: "refund",
    title: `Refund for ${tournament.name}`,
    body: reason ? `${line} Note from the organizers: ${reason}` : line,
    href: `/me/tournaments/${tournament.slug}`,
    email: {
      to: to.email,
      subject: `Refund for ${tournament.name}`,
      react: RefundEmail({
        name: firstName(to.name),
        tournamentName: tournament.name,
        amount,
        reason,
        byHand,
        appUrl: env.APP_URL,
      }),
    },
  }
}

/**
 * Admin refund for one of a tournament's registrations (default: everything
 * that seat paid). A seat a captain paid for is refunded back to the captain's
 * payment. A full refund frees the spot and takes the player out of the
 * brackets. The payer is emailed unless `notify` is false (e.g. they were told
 * in person).
 */
export async function refundRegistration(
  tournamentId: string,
  registrationId: string,
  opts: RefundOptions & { amountCents?: number; notify?: boolean }
) {
  const [registration] = await db
    .select()
    .from(registrations)
    .where(and(eq(registrations.id, registrationId), eq(registrations.tournamentId, tournamentId)))
    .limit(1)
  if (!registration) throw new ActionError(NOT_FOUND)
  if (registration.status !== "confirmed") throw new ActionError("Only confirmed registrations can be refunded.")
  const refundable = registration.amountCents - registration.refundedCents
  const amount = Math.min(opts.amountCents ?? refundable, refundable)
  let refunded = 0
  if (amount > 0 && registration.paymentId) {
    // The admin refunds it here after sending money paid by hand back themselves.
    refunded = await refundPaymentAmount(registration.paymentId, amount, registration.id, {
      ...opts,
      byHand: "recorded",
    })
  }
  const fullyRefunded = registration.refundedCents + refunded >= registration.amountCents
  await db
    .update(registrations)
    .set({
      refundedCents: registration.refundedCents + refunded,
      ...(fullyRefunded ? { status: "refunded" as const, canceledAt: new Date() } : {}),
    })
    .where(eq(registrations.id, registrationId))
  if (fullyRefunded && registration.teamId) await deleteTeamIfEmpty(db, registration.teamId)
  if (fullyRefunded) await removeRegistrationFromBrackets(registration.id, opts.actorId, new Date())
  // The spot they gave up goes to the next person on the wait list.
  if (fullyRefunded) await fillOpenSpots(registration.tournamentId, new Date())
  // Percent prize pools are fees net of refunds, so finished brackets re-split their payouts.
  if (refunded > 0) await rebuildTournamentDerived(registration.tournamentId, new Date())

  if (refunded > 0 && opts.notify !== false) {
    const [row] = await db
      .select({
        userId: user.id,
        email: user.email,
        name: user.name,
        tournament: { name: tournaments.name, slug: tournaments.slug },
      })
      .from(registrations)
      .innerJoin(user, eq(user.id, registrations.userId))
      .innerJoin(tournaments, eq(tournaments.id, registrations.tournamentId))
      .where(eq(registrations.id, registrationId))
      .limit(1)
    // The money goes back to whoever paid (the captain, for a covered seat).
    const [payer] = registration.paymentId
      ? await db
          .select({
            userId: user.id,
            email: user.email,
            name: user.name,
            provider: payments.provider,
            method: payments.method,
          })
          .from(payments)
          .innerJoin(user, eq(user.id, payments.payerUserId))
          .where(eq(payments.id, registration.paymentId))
          .limit(1)
      : []
    const recipient = payer ?? row
    if (recipient && row) {
      await notify(
        refundNotice(recipient, row.tournament, refunded, opts.reason, payer ? byHandRefund(payer, "sent") : null)
      )
    }
  }
  return { refundedCents: refunded, fullyRefunded }
}

/**
 * Refunds a captain for the seats they paid for on one of a tournament's teams
 * that no teammate claimed. The seats are taken off the team first (its row
 * locked, as joining the team locks it), so a double click or a teammate
 * joining at that moment can't make it refund a seat twice or one that's taken.
 */
export async function refundUnclaimedSeats(tournamentId: string, teamId: string, opts: RefundOptions) {
  const claim = await db.transaction(async (tx) => {
    const [team] = await tx
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.id, teamId), eq(teams.tournamentId, tournamentId)))
      .for("update")
      .limit(1)
    if (!team) throw new ActionError(NOT_FOUND)
    const prepaid = await unclaimedPrepaidSeats(tx, teamId)
    if (!prepaid.captainPaymentId || prepaid.unclaimed === 0) {
      throw new ActionError("There are no unclaimed seats to refund.")
    }
    const [payment] = await tx.select().from(payments).where(eq(payments.id, prepaid.captainPaymentId)).limit(1)
    await tx
      .update(teams)
      .set({ prepaidSeats: sql`${teams.prepaidSeats} - ${prepaid.unclaimed}` })
      .where(eq(teams.id, teamId))
    return { paymentId: payment.id, seats: prepaid.unclaimed, cents: prepaid.unclaimed * payment.unitAmountCents }
  })
  try {
    // The admin refunds it from the registrations page, after sending money paid by hand back themselves.
    return await refundPaymentAmount(claim.paymentId, claim.cents, null, { ...opts, byHand: "recorded" })
  } catch (error) {
    // Nothing went back, so the seats are still the captain's to refund.
    await db
      .update(teams)
      .set({ prepaidSeats: sql`${teams.prepaidSeats} + ${claim.seats}` })
      .where(eq(teams.id, teamId))
    throw error
  }
}

/**
 * Cancels a tournament and refunds everyone. Safe to re-run (retries refunds
 * that failed). Card payments go back through their provider. Money paid by
 * hand (Zelle, Venmo, Cash App, PayPal, cash) becomes refunds an admin owes, in Refunds to send.
 * Zelle and PayPal payments players sent that nobody confirmed yet stay in
 * Payments to confirm, since the money may have arrived: confirming one turns
 * it into a refund to send.
 */
export async function cancelTournament(
  tournamentId: string,
  reason: string | null,
  /** Who canceled it: the host (one of its members), or a Baseline admin. */
  by: { actorId: string; kind: "host" | "admin" },
  now: Date
) {
  const { actorId } = by
  const { confirmed, awaiting } = await db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId)).for("update").limit(1)
    if (!t) throw new ActionError(NOT_FOUND)
    if (t.status === "completed") throw new ActionError("A completed tournament can't be canceled.")
    if (t.status !== "canceled") {
      await tx
        .update(tournaments)
        .set({ status: "canceled", canceledAt: now, cancelReason: reason, cancelKind: by.kind, canceledBy: actorId })
        .where(eq(tournaments.id, tournamentId))
    }
    const pending = await tx
      .select({
        id: registrations.id,
        paymentId: registrations.paymentId,
        provider: payments.provider,
        sentAt: payments.sentAt,
      })
      .from(registrations)
      .leftJoin(payments, eq(payments.id, registrations.paymentId))
      .where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.status, "pending")))
    const sent = pending.filter((p) => p.provider === "manual" && p.sentAt)
    for (const p of pending) {
      if (!sent.includes(p)) await releasePendingRegistration(tx, p.id, p.paymentId, "expired", now)
    }
    const people = (status: "confirmed" | "pending", ids?: string[]) =>
      tx
        .select({
          userId: registrations.userId,
          email: user.email,
          name: user.name,
          tournament: tournaments.name,
          slug: tournaments.slug,
        })
        .from(registrations)
        .innerJoin(user, eq(user.id, registrations.userId))
        .innerJoin(tournaments, eq(tournaments.id, registrations.tournamentId))
        .where(
          and(
            eq(registrations.tournamentId, tournamentId),
            eq(registrations.status, status),
            ids ? inArray(registrations.id, ids) : undefined
          )
        )
    return {
      confirmed: await people("confirmed"),
      awaiting: sent.length
        ? await people(
            "pending",
            sent.map((p) => p.id)
          )
        : [],
    }
  })

  const refundable = await db
    .select({
      id: payments.id,
      payer: payments.payerUserId,
      provider: payments.provider,
      method: payments.method,
      remaining: sql<number>`${payments.amountCents} - ${payments.refundedCents}`.mapWith(Number),
    })
    .from(payments)
    .where(
      and(
        eq(payments.tournamentId, tournamentId),
        inArray(payments.status, ["succeeded", "partially_refunded"]),
        // Free entries record a $0 payment: there's nothing to send back.
        sql`${payments.amountCents} > ${payments.refundedCents}`
      )
    )
  const refundedByPayer = new Map<string, { cents: number; byHand: ReturnType<typeof byHandRefund> }>()
  const failures: string[] = []
  for (const p of refundable) {
    try {
      const amount = await refundPaymentAmount(p.id, p.remaining, null, {
        reason: reason ?? "Tournament canceled",
        actorId,
        byHand: "owed",
      })
      const before = refundedByPayer.get(p.payer)
      refundedByPayer.set(p.payer, {
        cents: (before?.cents ?? 0) + amount,
        byHand: before?.byHand ?? byHandRefund(p, "owed"),
      })
    } catch (error) {
      failures.push(p.id)
      console.error("[cancel] Refund failed for payment", p.id, error)
    }
  }
  await db
    .update(registrations)
    .set({ status: "refunded", refundedCents: registrations.amountCents, canceledAt: now })
    .where(
      and(
        eq(registrations.tournamentId, tournamentId),
        eq(registrations.status, "confirmed"),
        failures.length
          ? sql`coalesce(${registrations.paymentId}::text, '') not in (${sql.join(
              failures.map((f) => sql`${f}`),
              sql`, `
            )})`
          : undefined
      )
    )

  for (const person of [...confirmed, ...awaiting]) {
    const refunded = refundedByPayer.get(person.userId)
    const refund = refunded?.cents ? { amount: formatMoney(refunded.cents), byHand: refunded.byHand } : null
    const paymentToCheck = awaiting.includes(person)
    const refundLine = !refund
      ? paymentToCheck
        ? "Once the organizers confirm the entry fee you sent, they'll send it back."
        : null
      : !refund.byHand
        ? `We've refunded ${refund.amount} to your original payment method.`
        : refund.byHand.method === "cash"
          ? `The organizers will give you back your ${refund.amount} in cash.`
          : `The organizers will send your ${refund.amount} back ${METHOD_PHRASE[refund.byHand.method]}.`
    await notify({
      userId: person.userId,
      kind: "tournament",
      title: `${person.tournament} is canceled`,
      body:
        [reason ? `From the organizers: ${reason}` : null, refundLine].filter(Boolean).join(" ") ||
        "The organizers canceled this tournament, so it won't take place.",
      href: `/me/tournaments/${person.slug}`,
      email: {
        to: person.email,
        subject: `${person.tournament} has been canceled`,
        react: TournamentCanceledEmail({
          name: firstName(person.name),
          tournamentName: person.tournament,
          refund,
          paymentToCheck,
          reason,
          appUrl: env.APP_URL,
        }),
      },
    })
  }
  return {
    refundedPayments: refundable.length - failures.length,
    failedPayments: failures.length,
    refundsToSend: refundable.filter((p) => paidByHand(p.provider) && !failures.includes(p.id)).length,
    paymentsToCheck: awaiting.length,
  }
}

/**
 * Admin adds a player who paid them directly (cash, or a Zelle, Venmo, Cash App or PayPal they
 * received; it counts toward the prize pool) or plays for free.
 */
export async function addOfflineRegistration(
  tx: Executor,
  input: {
    tournamentId: string
    userId: string
    source: "offline" | "comp"
    amountCents: number
    /** How a player who paid sent the money. */
    method?: PaymentMethod
    note: string | null
    teamId: string | null
  },
  snapshot: ProfileSnapshot,
  now: Date
) {
  // Money paid in person funds a prize pool just like an online fee, so it needs entry fees to be on.
  if (input.source === "offline" && !takesEntryFees(await loadPaymentOptions(tx))) {
    throw new ActionError("Paid entries are turned off while entry is free. Add the player as a free entry.")
  }
  const [payment] = await tx
    .insert(payments)
    .values({
      tournamentId: input.tournamentId,
      payerUserId: input.userId,
      provider: "offline",
      method: input.source === "offline" && input.amountCents > 0 ? (input.method ?? "cash") : null,
      purpose: input.teamId ? { kind: "team_join", teamId: input.teamId } : { kind: "solo" },
      seats: 1,
      unitAmountCents: input.amountCents,
      amountCents: input.amountCents,
      status: "succeeded",
      succeededAt: now,
    })
    .returning({ id: payments.id })
  const [registration] = await tx
    .insert(registrations)
    .values({
      tournamentId: input.tournamentId,
      userId: input.userId,
      status: "confirmed",
      mode: input.teamId ? "team" : "solo",
      teamId: input.teamId,
      source: input.source,
      paymentId: payment.id,
      amountCents: input.amountCents,
      profileSnapshot: snapshot,
      note: input.note ?? "Added by an admin",
      confirmedAt: now,
    })
    .returning({ id: registrations.id })
  return registration.id
}

/** Emails the "you're in" confirmation for a registration. */
export async function sendConfirmation(registrationId: string) {
  const [row] = await db
    .select({
      email: user.email,
      name: user.name,
      fullName: playerProfiles.fullName,
      t: tournaments,
      teamName: teams.name,
      inviteCode: teams.inviteCode,
      captainUserId: teams.captainUserId,
      userId: registrations.userId,
      paymentAmount: payments.amountCents,
      paymentSeats: payments.seats,
      paymentPayer: payments.payerUserId,
      paymentStatus: payments.status,
      paymentMethod: payments.method,
    })
    .from(registrations)
    .innerJoin(user, eq(user.id, registrations.userId))
    .innerJoin(tournaments, eq(tournaments.id, registrations.tournamentId))
    .leftJoin(playerProfiles, eq(playerProfiles.userId, registrations.userId))
    .leftJoin(teams, eq(teams.id, registrations.teamId))
    .leftJoin(payments, eq(payments.id, registrations.paymentId))
    .where(eq(registrations.id, registrationId))
    .limit(1)
  if (!row) return
  const timezone = await getAppTimezone()
  const isCaptain = row.captainUserId === row.userId
  const waived = row.paymentStatus === "waived"
  const paidByMe = row.paymentPayer === row.userId && row.paymentAmount && !waived
  const paid = waived
    ? "Nothing: the organizers waived your entry fee"
    : paidByMe
      ? `${formatMoney(row.paymentAmount!)}${row.paymentSeats && row.paymentSeats > 1 ? ` for ${row.paymentSeats} spots` : ""}${row.paymentMethod ? ` ${METHOD_PHRASE[row.paymentMethod]}` : ""}`
      : null
  const when = formatDateTime(row.t.startsAt, timezone)
  await notify({
    userId: row.userId,
    kind: "registration",
    title: `You're in: ${row.t.name}`,
    body: [
      `You're registered${row.teamName ? ` with Team ${row.teamName}` : ""}. ${when}. Where to play is on your registration.`,
      waived ? "The organizers waived your entry fee." : null,
    ]
      .filter(Boolean)
      .join(" "),
    href: `/me/tournaments/${row.t.slug}`,
    email: {
      to: row.email,
      subject: `You're in: ${row.t.name}`,
      react: RegistrationConfirmedEmail({
        name: firstName(row.fullName ?? row.name),
        appUrl: env.APP_URL,
        paid,
        tournament: {
          name: row.t.name,
          url: `${env.APP_URL}/tournaments/${row.t.slug}`,
          when,
          event: `${row.t.rules.gameName} · ${formatLabel(row.t.rules)}`,
        },
        joinDetails: row.t.venueDetails,
        myRegistrationUrl: `${env.APP_URL}/me/tournaments/${row.t.slug}`,
        team: row.teamName
          ? {
              name: row.teamName,
              teamSize: row.t.rules.teamSize,
              inviteUrl: isCaptain ? `${env.APP_URL}/join/${row.inviteCode}` : null,
            }
          : null,
      }),
    },
  })
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name
}
