import "server-only"

import { and, eq, gt, isNull, sql } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { waitlistEntries } from "@/lib/db/schema"

/** How many people are waiting for a spot (those with a spot held for them aren't counted). */
export async function getWaitlistLength(tournamentId: string): Promise<number> {
  await io()
  const [row] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(waitlistEntries)
    .where(and(eq(waitlistEntries.tournamentId, tournamentId), isNull(waitlistEntries.offeredAt)))
  return row?.n ?? 0
}

/** Spots held for people from the wait list to take (they count as filled until the hold runs out). */
export async function getHeldSpots(tournamentId: string, now: Date): Promise<number> {
  await io()
  const [row] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(waitlistEntries)
    .where(and(eq(waitlistEntries.tournamentId, tournamentId), gt(waitlistEntries.offerExpiresAt, now)))
  return row?.n ?? 0
}
