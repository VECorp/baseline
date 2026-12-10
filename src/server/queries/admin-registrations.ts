import "server-only"

import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import {
  hosts,
  payments,
  playerGames,
  riotProfiles,
  playerProfiles,
  registrations,
  teams,
  tournaments,
  type PaymentProviderName,
  user,
} from "@/lib/db/schema"
import type { PaymentMethod } from "@/lib/payments/manual"
import type { ManagedTournament } from "@/server/authz"
import { unclaimedPrepaidSeats } from "@/server/services/registration"
import { requireAdmin } from "@/server/session"
import { containsPattern } from "./search"

export type AdminRegistrationRow = {
  id: string
  userId: string
  name: string
  /** Only Baseline admins see players' emails; hosts see their names and player cards. */
  email: string | null
  handle: string | null
  photoUrl: string | null
  status: "pending" | "confirmed" | "canceled" | "refunded"
  mode: "solo" | "team"
  source: "online" | "offline" | "comp"
  teamId: string | null
  teamName: string | null
  isCaptain: boolean
  amountCents: number
  refundedCents: number
  /** The payment that covers their spot (their own, or their captain's); null when free or comped. */
  payment: {
    id: string
    provider: PaymentProviderName
    status: (typeof payments.$inferSelect)["status"]
    method: PaymentMethod | null
    sentAt: Date | null
  } | null
  coveredByCaptain: boolean
  /** Their rank when they registered (look it up in the tournament's rules). */
  skillLevelId: string
  /** Their Riot ID now, to invite them to the lobby (null if they haven't added one). */
  riotId: string | null
  /** Their League server from Riot (for their OP.GG link), once known. */
  riotPlatform: string | null
  createdAt: Date
  holdExpiresAt: Date | null
}

export async function listTournamentRegistrations(managed: ManagedTournament): Promise<AdminRegistrationRow[]> {
  await io()
  const tournamentId = managed.id
  const rows = await db
    .select({
      id: registrations.id,
      userId: registrations.userId,
      name: user.name,
      email: user.email,
      handle: playerProfiles.handle,
      photoUrl: playerProfiles.photoUrl,
      fullName: playerProfiles.fullName,
      riotId: playerGames.riotId,
      riotPlatform: riotProfiles.platform,
      status: registrations.status,
      mode: registrations.mode,
      source: registrations.source,
      teamId: registrations.teamId,
      teamName: teams.name,
      captainUserId: teams.captainUserId,
      amountCents: registrations.amountCents,
      refundedCents: registrations.refundedCents,
      payerUserId: payments.payerUserId,
      paymentId: payments.id,
      paymentProvider: payments.provider,
      paymentStatus: payments.status,
      paymentMethod: payments.method,
      paymentSentAt: payments.sentAt,
      snapshot: registrations.profileSnapshot,
      createdAt: registrations.createdAt,
      holdExpiresAt: registrations.holdExpiresAt,
    })
    .from(registrations)
    .innerJoin(user, eq(user.id, registrations.userId))
    .leftJoin(playerProfiles, eq(playerProfiles.userId, registrations.userId))
    // A player has one game row: their League of Legends account.
    .leftJoin(playerGames, eq(playerGames.userId, registrations.userId))
    .leftJoin(
      riotProfiles,
      and(eq(riotProfiles.userId, registrations.userId), eq(riotProfiles.riotId, playerGames.riotId))
    )
    .leftJoin(teams, eq(teams.id, registrations.teamId))
    .leftJoin(payments, eq(payments.id, registrations.paymentId))
    .where(
      and(
        eq(registrations.tournamentId, tournamentId),
        inArray(registrations.status, ["pending", "confirmed", "refunded"])
      )
    )
    .orderBy(
      sql`case ${registrations.status} when 'confirmed' then 0 when 'pending' then 1 else 2 end`,
      asc(teams.name),
      asc(registrations.createdAt)
    )
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    name: r.fullName ?? r.name,
    email: managed.access === "admin" ? r.email : null,
    handle: r.handle,
    photoUrl: r.photoUrl,
    status: r.status,
    mode: r.mode,
    source: r.source,
    teamId: r.teamId,
    teamName: r.teamName,
    isCaptain: r.captainUserId === r.userId,
    amountCents: r.amountCents,
    refundedCents: r.refundedCents,
    payment:
      r.paymentId && r.paymentProvider && r.paymentStatus
        ? {
            id: r.paymentId,
            provider: r.paymentProvider,
            status: r.paymentStatus,
            method: r.paymentMethod,
            sentAt: r.paymentSentAt,
          }
        : null,
    coveredByCaptain: Boolean(r.payerUserId && r.payerUserId !== r.userId),
    skillLevelId: r.snapshot.skillLevelId,
    riotId: r.riotId,
    riotPlatform: r.riotPlatform,
    createdAt: r.createdAt,
    holdExpiresAt: r.holdExpiresAt,
  }))
}

export async function listTeamsWithUnclaimedSeats(managed: ManagedTournament) {
  await io()
  const tournamentId = managed.id
  const rows = await db
    .select({ id: teams.id, name: teams.name, prepaidSeats: teams.prepaidSeats })
    .from(teams)
    .where(eq(teams.tournamentId, tournamentId))
  const withSeats = await Promise.all(
    rows.filter((t) => t.prepaidSeats > 0).map(async (t) => ({ ...t, ...(await unclaimedPrepaidSeats(db, t.id)) }))
  )
  return withSeats.filter((t) => t.unclaimed > 0).map((t) => ({ id: t.id, name: t.name, unclaimed: t.unclaimed }))
}

export type AdminPaymentRow = {
  id: string
  createdAt: Date
  status: (typeof payments.$inferSelect)["status"]
  provider: PaymentProviderName
  method: PaymentMethod | null
  amountCents: number
  refundedCents: number
  seats: number
  payerName: string
  payerEmail: string
  tournamentId: string
  tournamentName: string
  hostHandle: string
}

export const PAYMENT_FILTERS = ["all", "succeeded", "refunds", "pending", "failed"] as const
export type PaymentFilter = (typeof PAYMENT_FILTERS)[number]
export const PAYMENTS_PAGE_SIZE = 30

export async function listPaymentsForAdmin({ q, filter, page }: { q: string; filter: PaymentFilter; page: number }) {
  await io()
  await requireAdmin()
  const statusFilter =
    filter === "succeeded"
      ? inArray(payments.status, ["succeeded"])
      : filter === "refunds"
        ? inArray(payments.status, ["partially_refunded", "refunded"])
        : filter === "pending"
          ? eq(payments.status, "pending")
          : filter === "failed"
            ? inArray(payments.status, ["failed", "expired"])
            : undefined
  const term = q.trim()
  const pattern = containsPattern(term)
  const search = term
    ? or(ilike(user.name, pattern), ilike(user.email, pattern), ilike(tournaments.name, pattern))
    : undefined
  const where = and(statusFilter, search)
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: payments.id,
        createdAt: payments.createdAt,
        status: payments.status,
        provider: payments.provider,
        method: payments.method,
        amountCents: payments.amountCents,
        refundedCents: payments.refundedCents,
        seats: payments.seats,
        payerName: user.name,
        payerEmail: user.email,
        tournamentId: tournaments.id,
        tournamentName: tournaments.name,
        hostHandle: hosts.handle,
      })
      .from(payments)
      .innerJoin(user, eq(user.id, payments.payerUserId))
      .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .where(where)
      .orderBy(desc(payments.createdAt))
      .limit(PAYMENTS_PAGE_SIZE)
      .offset((page - 1) * PAYMENTS_PAGE_SIZE),
    db
      .select({ n: count() })
      .from(payments)
      .innerJoin(user, eq(user.id, payments.payerUserId))
      .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
      .where(where),
  ])
  return { rows: rows as AdminPaymentRow[], total: total.n }
}

/** Players (with complete profiles) an admin can add to a tournament. */
export async function searchPlayersForAdmin(q: string) {
  await io()
  await requireAdmin()
  const term = q.trim()
  if (term.length < 2) return []
  const pattern = containsPattern(term)
  return db
    .select({
      userId: playerProfiles.userId,
      fullName: playerProfiles.fullName,
      handle: playerProfiles.handle,
      photoUrl: playerProfiles.photoUrl,
      email: user.email,
    })
    .from(playerProfiles)
    .innerJoin(user, eq(user.id, playerProfiles.userId))
    .where(
      or(ilike(playerProfiles.fullName, pattern), ilike(playerProfiles.handle, pattern), ilike(user.email, pattern))
    )
    .orderBy(asc(playerProfiles.fullName))
    .limit(8)
}
