import "server-only"

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { payments, refunds, registrations, teams, tournaments } from "@/lib/db/schema"

export type MyRegistration = {
  id: string
  status: "pending" | "confirmed" | "canceled" | "refunded"
  mode: "solo" | "team"
  holdExpiresAt: Date | null
  team: { id: string; name: string; inviteCode: string; captainUserId: string } | null
  paymentId: string | null
  checkoutUrl: string | null
  /** A pending registration paid by Zelle, Venmo, Cash App or PayPal: whether they've said they sent it. */
  manualPayment: { sentAt: Date | null } | null
}

/** The player's current (pending or confirmed) registration for a tournament, if any. */
export async function getMyRegistration(userId: string, tournamentId: string): Promise<MyRegistration | null> {
  await io()
  const [row] = await db
    .select({
      id: registrations.id,
      status: registrations.status,
      mode: registrations.mode,
      holdExpiresAt: registrations.holdExpiresAt,
      paymentId: registrations.paymentId,
      teamId: teams.id,
      teamName: teams.name,
      inviteCode: teams.inviteCode,
      captainUserId: teams.captainUserId,
      checkoutUrl: payments.checkoutUrl,
      provider: payments.provider,
      sentAt: payments.sentAt,
    })
    .from(registrations)
    .leftJoin(teams, eq(teams.id, registrations.teamId))
    .leftJoin(payments, eq(payments.id, registrations.paymentId))
    .where(
      and(
        eq(registrations.userId, userId),
        eq(registrations.tournamentId, tournamentId),
        inArray(registrations.status, ["pending", "confirmed"])
      )
    )
    .orderBy(desc(registrations.createdAt))
    .limit(1)
  if (!row) return null
  return {
    id: row.id,
    status: row.status,
    mode: row.mode,
    holdExpiresAt: row.holdExpiresAt,
    paymentId: row.paymentId,
    checkoutUrl: row.checkoutUrl,
    manualPayment: row.status === "pending" && row.provider === "manual" ? { sentAt: row.sentAt } : null,
    team: row.teamId
      ? { id: row.teamId, name: row.teamName!, inviteCode: row.inviteCode!, captainUserId: row.captainUserId! }
      : null,
  }
}

export type MyTournamentRow = {
  registrationId: string
  status: "pending" | "confirmed" | "canceled" | "refunded"
  tournament: {
    id: string
    slug: string
    name: string
    startsAt: Date
    status: string
    formatName: string
    modeName: string | null
  }
  teamName: string | null
  /** Still paying by Zelle, Venmo, Cash App or PayPal: "send" (they haven't sent it yet) or "check" (an admin is checking it). */
  manualPayment: "send" | "check" | null
}

/** A player's tournaments (active and refunded registrations), soonest first. */
export async function listMyTournaments(userId: string): Promise<MyTournamentRow[]> {
  await io()
  const rows = await db
    .select({
      registrationId: registrations.id,
      status: registrations.status,
      teamName: teams.name,
      t: tournaments,
      provider: payments.provider,
      sentAt: payments.sentAt,
    })
    .from(registrations)
    .innerJoin(tournaments, eq(tournaments.id, registrations.tournamentId))
    .leftJoin(teams, eq(teams.id, registrations.teamId))
    .leftJoin(payments, eq(payments.id, registrations.paymentId))
    .where(and(eq(registrations.userId, userId), inArray(registrations.status, ["pending", "confirmed", "refunded"])))
    .orderBy(asc(tournaments.startsAt))
  return rows.map((r) => ({
    registrationId: r.registrationId,
    status: r.status,
    teamName: r.teamName,
    manualPayment: r.status === "pending" && r.provider === "manual" ? (r.sentAt ? "check" : "send") : null,
    tournament: {
      id: r.t.id,
      slug: r.t.slug,
      name: r.t.name,
      startsAt: r.t.startsAt,
      status: r.t.status,
      formatName: r.t.rules.formatName,
      modeName: r.t.rules.modeName ?? null,
    },
  }))
}

/** Where to play a tournament, for a player who's in (confirmed). Null for everyone else. */
export async function getJoinDetails(userId: string, tournamentId: string) {
  await io()
  const [row] = await db
    .select({ details: tournaments.venueDetails })
    .from(tournaments)
    .innerJoin(
      registrations,
      and(
        eq(registrations.tournamentId, tournaments.id),
        eq(registrations.userId, userId),
        eq(registrations.status, "confirmed")
      )
    )
    .where(eq(tournaments.id, tournamentId))
    .limit(1)
  return row?.details ?? null
}

/** Payment + refund history for the player's latest registration for a tournament (in any state). */
export async function getMyPaymentDetails(userId: string, tournamentId: string) {
  await io()
  const rows = await db
    .select({
      payment: payments,
      registrationStatus: registrations.status,
      registrationAmount: registrations.amountCents,
      registrationRefunded: registrations.refundedCents,
      source: registrations.source,
      /** A refund of money paid by hand that the organizers still have to send back. */
      refundOwed: sql<boolean>`exists (select 1 from ${refunds} where ${refunds.paymentId} = ${payments.id} and ${refunds.status} = 'pending')`,
    })
    .from(registrations)
    .leftJoin(payments, eq(payments.id, registrations.paymentId))
    .where(and(eq(registrations.userId, userId), eq(registrations.tournamentId, tournamentId)))
    .orderBy(desc(registrations.createdAt))
    .limit(1)
  return rows[0] ?? null
}
