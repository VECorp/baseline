import "server-only"

import { and, eq } from "drizzle-orm"

import { db } from "@/lib/db"
import { divisions, payouts, placements, tournaments } from "@/lib/db/schema"
import { ActionError } from "@/server/errors"
import { payoutLinesFor, placementGroups } from "./derived"

/** Marks one of a tournament's prizes as paid. */
export async function markPayoutPaid(
  tournamentId: string,
  payoutId: string,
  note: string | null,
  actorId: string,
  now: Date
) {
  const updated = await db
    .update(payouts)
    .set({ status: "paid", paidAt: now, paidBy: actorId, note })
    .where(and(eq(payouts.id, payoutId), eq(payouts.tournamentId, tournamentId), eq(payouts.status, "owed")))
    .returning({ id: payouts.id })
  if (!updated.length) throw new ActionError("This payout isn't waiting to be paid anymore. Refresh to see the latest.")
}

/** Undo "mark paid" (e.g. clicked by mistake). */
export async function markPayoutOwed(tournamentId: string, payoutId: string) {
  const updated = await db
    .update(payouts)
    .set({ status: "owed", paidAt: null, paidBy: null, note: null })
    .where(and(eq(payouts.id, payoutId), eq(payouts.tournamentId, tournamentId), eq(payouts.status, "paid")))
    .returning({ id: payouts.id })
  if (!updated.length) throw new ActionError("Only a paid payout can be marked unpaid.")
}

/**
 * Results changed after this payout was paid. Once the admin has settled the
 * difference (paid the rest, or got money back), the row takes on what the
 * standings now say: paid at the current amount, or void if they no longer place.
 */
export async function settlePayoutReview(
  tournamentId: string,
  payoutId: string,
  note: string,
  actorId: string,
  now: Date
) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(payouts)
      .where(and(eq(payouts.id, payoutId), eq(payouts.tournamentId, tournamentId)))
      .for("update")
      .limit(1)
    if (!row || row.status !== "needs_review") throw new ActionError("This payout no longer needs review.")
    const [division] = await tx.select().from(divisions).where(eq(divisions.id, row.divisionId)).limit(1)
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, row.tournamentId)).limit(1)
    const standings = await tx.select().from(placements).where(eq(placements.divisionId, division.id))
    const { lines } = await payoutLinesFor(
      tx,
      division,
      t,
      division.status === "completed" ? placementGroups(standings) : null
    )
    const line = lines.find((l) => l.entryId === row.entryId)
    await tx
      .update(payouts)
      .set(
        line
          ? {
              status: "paid",
              placeFrom: line.placeFrom,
              placeTo: line.placeTo,
              amountCents: line.cents,
              paidAt: now,
              paidBy: actorId,
              note,
            }
          : { status: "void", note }
      )
      .where(eq(payouts.id, payoutId))
    return { kept: Boolean(line) }
  })
}
