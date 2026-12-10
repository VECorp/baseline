import "server-only"

import { and, asc, eq, inArray } from "drizzle-orm"

import { db } from "@/lib/db"
import { divisions, matches } from "@/lib/db/schema"
import { localInputToUtc } from "@/lib/time"
import { ActionError, NOT_FOUND } from "@/server/errors"

/** Sets (or clears) when and where one of a tournament's matches is played. */
export async function setMatchSchedule(
  tournamentId: string,
  matchId: string,
  scheduledAt: Date | null,
  court: string | null
) {
  const updated = await db
    .update(matches)
    .set({ scheduledAt, court })
    .where(
      and(
        eq(matches.id, matchId),
        inArray(
          matches.divisionId,
          db.select({ id: divisions.id }).from(divisions).where(eq(divisions.tournamentId, tournamentId))
        )
      )
    )
    .returning({ id: matches.id })
  if (!updated.length) throw new ActionError(NOT_FOUND)
}

/**
 * Assigns start times and courts to the matches still to be played, round by
 * round: a round's matches fill the courts in waves, and a round starts after
 * the previous round's last wave. The 3rd-place match runs alongside the final.
 */
export async function autoSchedule(
  tournamentId: string,
  divisionId: string,
  opts: { startLocal: string; minutesPerMatch: number; courts: number; courtLabel: string; timeZone: string }
) {
  const [division] = await db
    .select({ id: divisions.id })
    .from(divisions)
    .where(and(eq(divisions.id, divisionId), eq(divisions.tournamentId, tournamentId)))
    .limit(1)
  if (!division) throw new ActionError("That bracket no longer exists.")
  const rows = await db
    .select()
    .from(matches)
    .where(eq(matches.divisionId, divisionId))
    .orderBy(asc(matches.round), asc(matches.position))
  const playable = rows.filter((m) => m.status === "ready" || m.status === "pending")
  const start = localInputToUtc(opts.startLocal, opts.timeZone)
  const slotMs = opts.minutesPerMatch * 60_000
  const updates: { id: string; scheduledAt: Date; court: string }[] = []

  const rounds = [...new Set(playable.filter((m) => m.bracket === "W").map((m) => m.round))].sort((a, b) => a - b)
  let roundStart = start.getTime()
  for (const round of rounds) {
    const inRound = playable.filter((m) => m.bracket === "W" && m.round === round)
    // The 3rd-place match shares the final's round.
    if (round === rounds[rounds.length - 1]) inRound.push(...playable.filter((m) => m.bracket === "P3"))
    inRound.forEach((m, i) => {
      const wave = Math.floor(i / opts.courts)
      updates.push({
        id: m.id,
        scheduledAt: new Date(roundStart + wave * slotMs),
        court: `${opts.courtLabel} ${(i % opts.courts) + 1}`,
      })
    })
    roundStart += Math.max(1, Math.ceil(inRound.length / opts.courts)) * slotMs
  }

  await db.transaction(async (tx) => {
    for (const u of updates) {
      await tx
        .update(matches)
        .set({ scheduledAt: u.scheduledAt, court: u.court })
        .where(and(eq(matches.id, u.id), eq(matches.divisionId, divisionId)))
    }
  })
  return { scheduled: updates.length }
}

/** Clears times and courts for every match in the given divisions. */
export async function clearSchedule(divisionIds: string[]) {
  if (!divisionIds.length) return
  await db.update(matches).set({ scheduledAt: null, court: null }).where(inArray(matches.divisionId, divisionIds))
}
