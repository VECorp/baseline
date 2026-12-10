import "server-only"

import { and, eq, inArray, ne, sql } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { hosts, payments, payoutPlaces, payouts, registrations, tournaments } from "@/lib/db/schema"
import { seatCapacity } from "@/lib/tournaments/registration-state"
import { hostCut, type HostCut } from "@/lib/tournaments/host-cut"
import { projectedPrizesCents } from "@/lib/tournaments/prizes"
import type { ManagedTournament } from "@/server/authz"

export type TournamentMoney = {
  /** Paid online, before refunds. */
  collectedCents: number
  refundedCents: number
  /** Cash/offline payments recorded by admins. */
  offlineCents: number
  /** What the prize pool is based on: online net of refunds, plus offline cash. */
  netCents: number
}

export async function getTournamentMoney(managed: ManagedTournament): Promise<TournamentMoney> {
  await io()
  const tournamentId = managed.id
  const [[online], [offline]] = await Promise.all([
    db
      .select({
        collected: sql<number>`coalesce(sum(${payments.amountCents}), 0)`.mapWith(Number),
        refunded: sql<number>`coalesce(sum(${payments.refundedCents}), 0)`.mapWith(Number),
      })
      .from(payments)
      .where(
        and(
          eq(payments.tournamentId, tournamentId),
          inArray(payments.status, ["succeeded", "partially_refunded", "refunded"]),
          // Taken online by any provider; cash is counted from registrations below.
          ne(payments.provider, "offline")
        )
      ),
    db
      .select({
        cents: sql<number>`coalesce(sum(${registrations.amountCents} - ${registrations.refundedCents}), 0)`.mapWith(
          Number
        ),
      })
      .from(registrations)
      .where(
        and(
          eq(registrations.tournamentId, tournamentId),
          eq(registrations.source, "offline"),
          eq(registrations.status, "confirmed")
        )
      ),
  ])
  return {
    collectedCents: online.collected,
    refundedCents: online.refunded,
    offlineCents: offline.cents,
    netCents: online.collected - online.refunded + offline.cents,
  }
}

export type TournamentCut = HostCut & {
  /** Prizes are what was paid out or is owed (the results are in), not a projection. */
  settled: boolean
  /** The same split if every spot is taken and paid, for planning (null once settled). */
  fullField: HostCut | null
}

/**
 * What the entry fees leave after prizes, split between the host and Baseline. Null for Baseline's
 * own tournaments (all of it is Baseline's) and for free ones. Until a bracket finishes, the
 * prizes are projected from what has been collected so far.
 */
export async function getTournamentCut(managed: ManagedTournament): Promise<TournamentCut | null> {
  await io()
  const [t] = await db
    .select({
      payoutKind: tournaments.payoutKind,
      prizeCapMultiple: tournaments.prizeCapMultiple,
      entryFeeCents: tournaments.entryFeeCents,
      maxEntries: tournaments.maxEntries,
      rules: tournaments.rules,
      official: hosts.official,
    })
    .from(tournaments)
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .where(eq(tournaments.id, managed.id))
    .limit(1)
  if (!t || t.official) return null
  const [money, places, [paid]] = await Promise.all([
    getTournamentMoney(managed),
    db.select().from(payoutPlaces).where(eq(payoutPlaces.tournamentId, managed.id)),
    db
      .select({
        cents: sql<number>`coalesce(sum(${payouts.amountCents}), 0)`.mapWith(Number),
        n: sql<number>`count(*)`.mapWith(Number),
      })
      .from(payouts)
      .where(and(eq(payouts.tournamentId, managed.id), ne(payouts.status, "void"))),
  ])
  if (t.entryFeeCents === 0 && money.netCents === 0) return null
  const settled = paid.n > 0
  const sorted = [...places].sort((a, b) => a.place - b.place)
  const project = (poolCents: number) =>
    hostCut(poolCents, projectedPrizesCents({ ...t, teamSize: t.rules.teamSize }, sorted, poolCents))
  if (settled) return { ...hostCut(money.netCents, paid.cents), settled, fullField: null }
  const fullPool = seatCapacity(t.maxEntries, t.rules.teamSize) * t.entryFeeCents
  return { ...project(money.netCents), settled, fullField: project(fullPool) }
}
