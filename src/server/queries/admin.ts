import "server-only"

import { and, count, eq, gt, inArray, sql } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { divisions, hosts, payouts, playerProfiles, tournaments } from "@/lib/db/schema"
import { requireAdmin } from "@/server/session"
import { listPausedHosts } from "./admin-hosts"
import { paymentTasksByTournament } from "./manual-payments"
import { countOpenReports } from "./reports"

export async function getAdminOverview() {
  await io()
  await requireAdmin()
  const now = new Date()
  const [[players], [live], [upcoming], [communityHosts]] = await Promise.all([
    db.select({ n: count() }).from(playerProfiles),
    db.select({ n: count() }).from(tournaments).where(eq(tournaments.status, "in_progress")),
    db
      .select({ n: count() })
      .from(tournaments)
      .where(and(inArray(tournaments.status, ["draft", "published", "in_progress"]), gt(tournaments.startsAt, now))),
    db.select({ n: count() }).from(hosts).where(eq(hosts.official, false)),
  ])
  return {
    players: players.n,
    liveTournaments: live.n,
    upcomingTournaments: upcoming.n,
    hosts: communityHosts.n,
  }
}

type TournamentTodoKind =
  "confirm_payments" | "send_refunds" | "review_brackets" | "enter_results" | "pay_out" | "review_payouts"

export type AdminTodo =
  | {
      kind: TournamentTodoKind
      tournamentId: string
      tournamentName: string
      /** For links into the tournament's workspace. */
      hostHandle: string
      count: number
      cents?: number
    }
  /** Players' reports waiting for an answer. */
  | { kind: "review_reports"; count: number }
  /** A host strikes paused, waiting for an admin to review them. */
  | { kind: "review_host"; hostHandle: string; hostName: string }

/**
 * What needs an admin right now: players' reports and paused hosts to review,
 * Zelle and PayPal payments to confirm and refunds to send back (entry fees
 * are Baseline's), plus Baseline's own tournaments' drafts to review, live
 * events, prizes to pay and payouts to recheck. Other hosts run their own.
 */
const tournamentColumns = { tournamentId: tournaments.id, tournamentName: tournaments.name, hostHandle: hosts.handle }

export async function getAdminTodos(): Promise<AdminTodo[]> {
  await io()
  await requireAdmin()
  const [reports, paused, payments, drafts, live, owed, review] = await Promise.all([
    countOpenReports(),
    listPausedHosts(),
    paymentTasksByTournament(),
    db
      .select({ ...tournamentColumns, count: count() })
      .from(divisions)
      .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .where(
        and(
          eq(hosts.official, true),
          eq(divisions.status, "draft"),
          inArray(tournaments.status, ["published", "in_progress"])
        )
      )
      .groupBy(tournaments.id, tournaments.name, hosts.handle),
    db
      .select({ ...tournamentColumns, count: count() })
      .from(divisions)
      .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .where(and(eq(hosts.official, true), inArray(divisions.status, ["published", "in_progress"])))
      .groupBy(tournaments.id, tournaments.name, hosts.handle),
    db
      .select({
        ...tournamentColumns,
        count: count(),
        cents: sql<number>`sum(${payouts.amountCents})`.mapWith(Number),
      })
      .from(payouts)
      .innerJoin(tournaments, eq(tournaments.id, payouts.tournamentId))
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .where(and(eq(hosts.official, true), eq(payouts.status, "owed")))
      .groupBy(tournaments.id, tournaments.name, hosts.handle),
    db
      .select({ ...tournamentColumns, count: count() })
      .from(payouts)
      .innerJoin(tournaments, eq(tournaments.id, payouts.tournamentId))
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .where(and(eq(hosts.official, true), eq(payouts.status, "needs_review")))
      .groupBy(tournaments.id, tournaments.name, hosts.handle),
  ])
  return [
    ...(reports ? [{ kind: "review_reports" as const, count: reports }] : []),
    ...paused.map((h) => ({ kind: "review_host" as const, hostHandle: h.handle, hostName: h.name })),
    ...payments.toConfirm.map((r) => ({ kind: "confirm_payments" as const, ...r })),
    ...payments.toSend.map((r) => ({ kind: "send_refunds" as const, ...r })),
    ...review.map((r) => ({ kind: "review_payouts" as const, ...r })),
    ...drafts.map((r) => ({ kind: "review_brackets" as const, ...r })),
    ...live.map((r) => ({ kind: "enter_results" as const, ...r })),
    ...owed.map((r) => ({ kind: "pay_out" as const, ...r })),
  ]
}
