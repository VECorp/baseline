import "server-only"

import { and, eq, inArray } from "drizzle-orm"

import { db } from "@/lib/db"
import { registrations, teams, tournaments } from "@/lib/db/schema"
import type { PaymentMethod } from "@/lib/payments/manual"
import { ActionError, NOT_FOUND } from "@/server/errors"
import { addOfflineRegistration } from "./payments"
import { profileSnapshotFor } from "./registration"

// A tournament's players, from the organizers' side.

/**
 * Registers a player who paid the organizers directly (cash, or a Zelle or
 * PayPal they received) or plays free, confirmed right away. Only onto one of
 * the tournament's own teams.
 */
export async function addPlayerDirectly(
  tournamentId: string,
  input: {
    userId: string
    source: "offline" | "comp"
    amountCents: number
    method: PaymentMethod
    teamId: string | null
    note: string | null
  },
  now: Date
) {
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId)).for("update").limit(1)
    if (!t) throw new ActionError(NOT_FOUND)
    if (t.status === "completed" || t.status === "canceled") throw new ActionError(`This tournament is ${t.status}.`)
    const [existing] = await tx
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(
          eq(registrations.tournamentId, t.id),
          eq(registrations.userId, input.userId),
          inArray(registrations.status, ["pending", "confirmed"])
        )
      )
      .limit(1)
    if (existing) throw new ActionError("That player is already registered.")
    if (input.teamId) {
      const [team] = await tx
        .select({ id: teams.id })
        .from(teams)
        .where(and(eq(teams.id, input.teamId), eq(teams.tournamentId, t.id)))
        .limit(1)
      if (!team) throw new ActionError("That team isn't in this tournament.")
    }
    const snapshot = await profileSnapshotFor(tx, input.userId)
    return addOfflineRegistration(
      tx,
      {
        tournamentId: t.id,
        userId: input.userId,
        source: input.source,
        amountCents: input.source === "comp" ? 0 : input.amountCents,
        method: input.method,
        note: input.note,
        teamId: input.teamId,
      },
      snapshot,
      now
    )
  })
}
