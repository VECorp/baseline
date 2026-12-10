// Players' reports about demo tournaments, so Admin > Reports has something to
// review: one waiting on a community host's event, one an admin dismissed on
// one of Baseline's. Each tournament gets its reports once; resolving the
// open one (and the strike that can bring) is left to whoever's reviewing.
import { and, asc, eq, inArray } from "drizzle-orm"

import { ADMIN_ROLES } from "@/lib/roles"
import { db } from "@/lib/db"
import { registrations, tournamentReports, tournaments, user } from "@/lib/db/schema"
import type { ReportReason } from "@/lib/hosts/reports"

const HOUR_MS = 60 * 60 * 1000

const DEMO_REPORTS: {
  tournament: string
  reason: ReportReason
  details: string
  /** Filed this long after the start. */
  afterHours: number
  dismissed?: { note: string; afterHours: number }
}[] = [
  {
    tournament: "Late Night Doubles",
    reason: "prize_not_delivered",
    details:
      "The winners' cans of balls never showed up. The host said they'd bring them to the next ladder night, and we haven't heard anything since.",
    afterHours: 50,
  },
  {
    tournament: "Summer Doubles Shootout",
    reason: "other",
    details: "The semifinal started 40 minutes late, and nobody at the courts said why.",
    afterHours: 20,
    dismissed: {
      note: "A late start, but every match went ahead. Asked the organizers to announce delays at check-in next time.",
      afterHours: 30,
    },
  },
]

export async function seedDemoReports() {
  const [admin] = await db
    .select({ id: user.id })
    .from(user)
    .where(inArray(user.role, ADMIN_ROLES))
    .orderBy(asc(user.createdAt))
    .limit(1)
  let created = 0
  for (const demo of DEMO_REPORTS) {
    const [t] = await db
      .select({ id: tournaments.id, startsAt: tournaments.startsAt })
      .from(tournaments)
      .where(eq(tournaments.name, demo.tournament))
      .limit(1)
    if (!t) continue
    const [reported] = await db
      .select({ id: tournamentReports.id })
      .from(tournamentReports)
      .where(eq(tournamentReports.tournamentId, t.id))
      .limit(1)
    if (reported) continue
    // Someone who played in it.
    const [player] = await db
      .select({ userId: registrations.userId })
      .from(registrations)
      .where(and(eq(registrations.tournamentId, t.id), eq(registrations.status, "confirmed")))
      .orderBy(asc(registrations.createdAt))
      .limit(1)
    if (!player) continue
    const filedAt = new Date(t.startsAt.getTime() + demo.afterHours * HOUR_MS)
    await db.insert(tournamentReports).values({
      tournamentId: t.id,
      reporterId: player.userId,
      reason: demo.reason,
      details: demo.details,
      createdAt: filedAt,
      updatedAt: filedAt,
      ...(demo.dismissed
        ? {
            status: "dismissed" as const,
            resolvedBy: admin?.id ?? null,
            resolvedAt: new Date(t.startsAt.getTime() + demo.dismissed.afterHours * HOUR_MS),
            resolutionNote: demo.dismissed.note,
          }
        : {}),
    })
    created++
  }
  if (created) console.log(`+ ${created} demo reports`)
}
