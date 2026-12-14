import "server-only"

import { and, asc, count, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import {
  BY_HAND_PROVIDERS,
  hosts,
  payments,
  playerProfiles,
  refunds,
  registrations,
  teams,
  tournaments,
  user,
} from "@/lib/db/schema"
import type { ManualMethod, PaymentMethod } from "@/lib/payments/manual"
import { requireAdmin } from "@/server/session"

// What admins do by hand for entry fees paid by Zelle, Venmo, Cash App or PayPal: confirm the
// payments players sent, and send back refunds that are owed.

export type PaymentToConfirm = {
  paymentId: string
  reference: string | null
  amountCents: number
  seats: number
  /** How they paid; null until they say they've sent it. */
  method: ManualMethod | null
  sentAt: Date | null
  /** The name on the account they paid from. */
  sentFrom: string | null
  /** When the spot is released if they haven't said they've paid (null once they have). */
  holdExpiresAt: Date | null
  createdAt: Date
  payer: { userId: string; name: string; email: string; photoUrl: string | null }
  tournament: { id: string; name: string; status: string; hostHandle: string }
  teamName: string | null
  /** Their spot is still held. False when the hold ran out and the spot was taken before they said they'd paid. */
  spotHeld: boolean
  /** They said they did send it after an admin marked it not received, with this note. */
  askedAgain: boolean
  payerNote: string | null
}

/** Zelle and PayPal payments waiting for an admin, the ones players say they've sent first. */
export async function listPaymentsToConfirm(tournamentId?: string): Promise<PaymentToConfirm[]> {
  await io()
  await requireAdmin()
  const rows = await db
    .select({
      payment: payments,
      name: user.name,
      email: user.email,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
      tournamentName: tournaments.name,
      tournamentStatus: tournaments.status,
      hostHandle: hosts.handle,
      teamName: teams.name,
      registrationStatus: registrations.status,
    })
    .from(payments)
    .innerJoin(user, eq(user.id, payments.payerUserId))
    .leftJoin(playerProfiles, eq(playerProfiles.userId, payments.payerUserId))
    .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .leftJoin(
      registrations,
      and(eq(registrations.paymentId, payments.id), eq(registrations.userId, payments.payerUserId))
    )
    .leftJoin(teams, eq(teams.id, registrations.teamId))
    .where(
      and(
        eq(payments.provider, "manual"),
        eq(payments.status, "pending"),
        tournamentId ? eq(payments.tournamentId, tournamentId) : undefined
      )
    )
    .orderBy(sql`${payments.sentAt} asc nulls last`, asc(payments.createdAt))
  return rows.map((r) => ({
    paymentId: r.payment.id,
    reference: r.payment.reference,
    amountCents: r.payment.amountCents,
    seats: r.payment.seats,
    method: r.payment.method === "cash" ? null : r.payment.method,
    sentAt: r.payment.sentAt,
    sentFrom: r.payment.sentFrom,
    holdExpiresAt: r.payment.expiresAt,
    createdAt: r.payment.createdAt,
    payer: { userId: r.payment.payerUserId, name: r.fullName ?? r.name, email: r.email, photoUrl: r.photoUrl },
    tournament: {
      id: r.payment.tournamentId,
      name: r.tournamentName,
      status: r.tournamentStatus,
      hostHandle: r.hostHandle,
    },
    teamName: r.teamName,
    spotHeld: r.registrationStatus === "pending",
    askedAgain: r.payment.reviewedAt !== null,
    payerNote: r.payment.payerNote,
  }))
}

export type RefundToSend = {
  refundId: string
  amountCents: number
  reason: string | null
  createdAt: Date
  method: PaymentMethod
  /** The name on the account they paid from, if they paid by Zelle, Venmo, Cash App or PayPal. */
  sentFrom: string | null
  payer: { userId: string; name: string; email: string }
  tournament: { id: string; name: string; hostHandle: string }
}

/** Refunds of money paid by hand (Zelle, Venmo, Cash App, PayPal, cash) that an admin still has to send back. */
export async function listRefundsToSend(tournamentId?: string): Promise<RefundToSend[]> {
  await io()
  await requireAdmin()
  const rows = await db
    .select({
      refund: refunds,
      method: payments.method,
      sentFrom: payments.sentFrom,
      payerUserId: payments.payerUserId,
      tournamentId: payments.tournamentId,
      name: user.name,
      email: user.email,
      fullName: playerProfiles.fullName,
      tournamentName: tournaments.name,
      hostHandle: hosts.handle,
    })
    .from(refunds)
    .innerJoin(payments, eq(payments.id, refunds.paymentId))
    .innerJoin(user, eq(user.id, payments.payerUserId))
    .leftJoin(playerProfiles, eq(playerProfiles.userId, payments.payerUserId))
    .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .where(owedRefunds(tournamentId))
    .orderBy(asc(refunds.createdAt))
  return rows.map((r) => ({
    refundId: r.refund.id,
    amountCents: r.refund.amountCents,
    reason: r.refund.reason,
    createdAt: r.refund.createdAt,
    method: r.method ?? "cash",
    sentFrom: r.sentFrom,
    payer: { userId: r.payerUserId, name: r.fullName ?? r.name, email: r.email },
    tournament: { id: r.tournamentId, name: r.tournamentName, hostHandle: r.hostHandle },
  }))
}

function owedRefunds(tournamentId?: string): SQL | undefined {
  return and(
    eq(refunds.status, "pending"),
    inArray(payments.provider, [...BY_HAND_PROVIDERS]),
    tournamentId ? eq(payments.tournamentId, tournamentId) : undefined
  )
}

/** Payments players say they've sent plus refunds to send back: what the Payments menu item counts. */
export async function countPaymentTasks() {
  await io()
  await requireAdmin()
  const [[sent], [owed]] = await Promise.all([
    db
      .select({ n: count() })
      .from(payments)
      .where(and(eq(payments.provider, "manual"), eq(payments.status, "pending"), isNotNull(payments.sentAt))),
    db
      .select({ n: count() })
      .from(refunds)
      .innerJoin(payments, eq(payments.id, refunds.paymentId))
      .where(owedRefunds()),
  ])
  return sent.n + owed.n
}

/** Per tournament: payments to confirm and refunds to send, for the dashboard's to-do list. */
export async function paymentTasksByTournament() {
  const [toConfirm, toSend] = await Promise.all([
    db
      .select({
        tournamentId: tournaments.id,
        tournamentName: tournaments.name,
        hostHandle: hosts.handle,
        count: count(),
      })
      .from(payments)
      .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .where(and(eq(payments.provider, "manual"), eq(payments.status, "pending"), isNotNull(payments.sentAt)))
      .groupBy(tournaments.id, tournaments.name, hosts.handle),
    db
      .select({
        tournamentId: tournaments.id,
        tournamentName: tournaments.name,
        hostHandle: hosts.handle,
        count: count(),
        cents: sql<number>`sum(${refunds.amountCents})`.mapWith(Number),
      })
      .from(refunds)
      .innerJoin(payments, eq(payments.id, refunds.paymentId))
      .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .where(owedRefunds())
      .groupBy(tournaments.id, tournaments.name, hosts.handle),
  ])
  return { toConfirm, toSend }
}
