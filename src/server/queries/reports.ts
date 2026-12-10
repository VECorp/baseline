import "server-only"

import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { hosts, hostStrikes, playerProfiles, tournamentReports, tournaments, user } from "@/lib/db/schema"
import type { ReportReason, ReportStatus } from "@/lib/hosts/reports"
import { requireAdmin } from "@/server/session"

export const REPORT_FILTERS = ["open", "resolved", "all"] as const
export type ReportFilter = (typeof REPORT_FILTERS)[number]
export const REPORTS_PAGE_SIZE = 25

export type AdminReport = {
  id: string
  reason: ReportReason
  details: string | null
  status: ReportStatus
  createdAt: Date
  resolvedAt: Date | null
  resolutionNote: string | null
  resolvedBy: string | null
  tournament: { id: string; name: string; slug: string; startsAt: Date }
  host: { id: string; handle: string; name: string; official: boolean }
  reporter: { id: string; name: string; handle: string | null; photoUrl: string | null }
  /** The host already has a strike for this tournament from an upheld report, so upholding adds none. */
  struck: boolean
  /** Other reports about the same tournament still open. */
  othersOpen: number
}

const resolver = alias(user, "resolver")
const resolverProfile = alias(playerProfiles, "resolver_profile")

/**
 * Players' reports about tournaments: open ones oldest first (a queue),
 * resolved ones newest first.
 */
export async function listReportsForAdmin({ filter, page }: { filter: ReportFilter; page: number }) {
  await io()
  await requireAdmin()
  const where =
    filter === "open"
      ? eq(tournamentReports.status, "open")
      : filter === "resolved"
        ? ne(tournamentReports.status, "open")
        : undefined
  const order =
    filter === "open"
      ? [asc(tournamentReports.createdAt), asc(tournamentReports.id)]
      : filter === "resolved"
        ? [desc(tournamentReports.resolvedAt), desc(tournamentReports.id)]
        : [desc(tournamentReports.createdAt), desc(tournamentReports.id)]

  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: tournamentReports.id,
        reason: tournamentReports.reason,
        details: tournamentReports.details,
        status: tournamentReports.status,
        createdAt: tournamentReports.createdAt,
        resolvedAt: tournamentReports.resolvedAt,
        resolutionNote: tournamentReports.resolutionNote,
        resolvedBy: sql<string | null>`coalesce(${resolverProfile.fullName}, ${resolver.name})`,
        tournament: {
          id: tournaments.id,
          name: tournaments.name,
          slug: tournaments.slug,
          startsAt: tournaments.startsAt,
        },
        host: { id: hosts.id, handle: hosts.handle, name: hosts.name, official: hosts.official },
        reporter: {
          id: user.id,
          name: sql<string>`coalesce(${playerProfiles.fullName}, ${user.name})`,
          handle: playerProfiles.handle,
          photoUrl: playerProfiles.photoUrl,
        },
      })
      .from(tournamentReports)
      .innerJoin(tournaments, eq(tournaments.id, tournamentReports.tournamentId))
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .innerJoin(user, eq(user.id, tournamentReports.reporterId))
      .leftJoin(playerProfiles, eq(playerProfiles.userId, tournamentReports.reporterId))
      .leftJoin(resolver, eq(resolver.id, tournamentReports.resolvedBy))
      .leftJoin(resolverProfile, eq(resolverProfile.userId, tournamentReports.resolvedBy))
      .where(where)
      .orderBy(...order)
      .limit(REPORTS_PAGE_SIZE)
      .offset((page - 1) * REPORTS_PAGE_SIZE),
    db.select({ n: count() }).from(tournamentReports).where(where),
  ])

  const tournamentIds = [...new Set(rows.map((r) => r.tournament.id))]
  const [struck, open] = tournamentIds.length
    ? await Promise.all([
        db
          .select({ tournamentId: hostStrikes.tournamentId })
          .from(hostStrikes)
          .where(
            and(
              inArray(hostStrikes.tournamentId, tournamentIds),
              eq(hostStrikes.kind, "upheld_report"),
              isNull(hostStrikes.voidedAt)
            )
          ),
        db
          .select({ tournamentId: tournamentReports.tournamentId, n: count() })
          .from(tournamentReports)
          .where(and(inArray(tournamentReports.tournamentId, tournamentIds), eq(tournamentReports.status, "open")))
          .groupBy(tournamentReports.tournamentId),
      ])
    : [[], []]
  const struckIds = new Set(struck.map((s) => s.tournamentId))
  const openBy = new Map(open.map((o) => [o.tournamentId, o.n]))
  return {
    total: total.n,
    rows: rows.map((row): AdminReport => ({
      ...row,
      struck: struckIds.has(row.tournament.id),
      othersOpen: (openBy.get(row.tournament.id) ?? 0) - (row.status === "open" ? 1 : 0),
    })),
  }
}

/** Reports waiting for an admin (the sidebar's count and the dashboard's to-do). */
export async function countOpenReports() {
  await io()
  await requireAdmin()
  const [row] = await db.select({ n: count() }).from(tournamentReports).where(eq(tournamentReports.status, "open"))
  return row?.n ?? 0
}
