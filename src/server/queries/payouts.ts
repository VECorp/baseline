import "server-only"

import { and, asc, eq, inArray, ne } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import {
  divisions,
  entries,
  entryMembers,
  payouts,
  placements,
  playerProfiles,
  tournaments,
  user,
} from "@/lib/db/schema"
import type { ManagedTournament } from "@/server/authz"
import { payoutLinesFor, placementGroups } from "@/server/services/derived"

export type AdminPayoutRow = {
  id: string
  entryId: string
  entryName: string
  members: { fullName: string; photoUrl: string | null }[]
  placeFrom: number
  placeTo: number
  amountCents: number
  status: "owed" | "paid" | "needs_review"
  paidAt: Date | null
  paidByName: string | null
  note: string | null
  /** For rows under review: what the standings say now (null = no longer places). */
  current: { placeFrom: number; placeTo: number; cents: number } | null
}

export type AdminPayoutDivision = {
  id: string
  name: string
  status: (typeof divisions.$inferSelect)["status"]
  rows: AdminPayoutRow[]
  /** Prize money for places nobody reached (stays with the house). */
  unclaimedCents: number
}

/** Every bracket's payouts, for the tournament's Payouts tab. */
export async function getTournamentPayouts(managed: ManagedTournament): Promise<AdminPayoutDivision[]> {
  await io()
  const tournamentId = managed.id
  const [t] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1)
  if (!t) return []
  const divisionRows = await db
    .select()
    .from(divisions)
    .where(and(eq(divisions.tournamentId, tournamentId), ne(divisions.status, "draft")))
    .orderBy(asc(divisions.sortOrder))
  if (!divisionRows.length) return []
  const ids = divisionRows.map((d) => d.id)
  const [rows, standings] = await Promise.all([
    db
      .select({ payout: payouts, entryName: entries.name, paidByName: user.name })
      .from(payouts)
      .innerJoin(entries, eq(entries.id, payouts.entryId))
      .leftJoin(user, eq(user.id, payouts.paidBy))
      .where(and(inArray(payouts.divisionId, ids), ne(payouts.status, "void")))
      .orderBy(asc(payouts.placeFrom), asc(entries.name)),
    db.select().from(placements).where(inArray(placements.divisionId, ids)),
  ])
  const members = rows.length
    ? await db
        .select({ entryId: entryMembers.entryId, fullName: playerProfiles.fullName, photoUrl: playerProfiles.photoUrl })
        .from(entryMembers)
        .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
        .where(
          inArray(
            entryMembers.entryId,
            rows.map((r) => r.payout.entryId)
          )
        )
    : []

  return Promise.all(
    divisionRows.map(async (d) => {
      const finished = d.status === "completed"
      const { lines, unclaimedCents } = await payoutLinesFor(
        db,
        d,
        t,
        finished ? placementGroups(standings.filter((p) => p.divisionId === d.id)) : null
      )
      return {
        id: d.id,
        name: d.name,
        status: d.status,
        unclaimedCents,
        rows: rows
          .filter((r) => r.payout.divisionId === d.id)
          .map(({ payout: p, entryName, paidByName }): AdminPayoutRow => {
            const line = lines.find((l) => l.entryId === p.entryId)
            return {
              id: p.id,
              entryId: p.entryId,
              entryName,
              members: members
                .filter((m) => m.entryId === p.entryId)
                .map(({ fullName, photoUrl }) => ({ fullName, photoUrl })),
              placeFrom: p.placeFrom,
              placeTo: p.placeTo,
              amountCents: p.amountCents,
              status: p.status as AdminPayoutRow["status"],
              paidAt: p.paidAt,
              paidByName,
              note: p.note,
              current: line ? { placeFrom: line.placeFrom, placeTo: line.placeTo, cents: line.cents } : null,
            }
          }),
      }
    })
  )
}
