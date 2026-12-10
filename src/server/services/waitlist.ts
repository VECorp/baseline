import "server-only"

import { and, asc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm"

import { WaitlistSpotEmail } from "@/emails/waitlist-emails"
import { db } from "@/lib/db"
import { registrations, tournaments, user, waitlistEntries } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { formatDateTime, formatMoney } from "@/lib/format"
import { canFit } from "@/lib/tournaments/registration-state"
import { ActionError } from "@/server/errors"
import { getAppTimezone } from "@/server/queries/settings"
import { notify } from "./notify"
import { assertCanRegister } from "./registration"
import { activeRegistration, getOccupancy } from "./tournaments"

/** How long a spot is held for someone from the wait list who has to pay (never past the deadline). */
export const OFFER_HOURS = 24

type Player = { userId: string }

/** Where a player stands on a tournament's wait list: a place in line, or a spot held for them. */
export type WaitlistStanding = { position: number; offerExpiresAt: Date | null }

/** Puts a player on the wait list of a full tournament. Safe to repeat. */
export async function joinWaitlist(player: Player, tournamentId: string, now: Date): Promise<WaitlistStanding> {
  await db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId)).for("update").limit(1)
    if (!t || t.status === "draft") throw new ActionError("That tournament isn't open.")
    if (t.status !== "published" || now >= t.registrationDeadline) {
      throw new ActionError("Registration is closed for this tournament.")
    }
    const { rules } = t
    if (rules.teamSize > 1 && !rules.allowSolo) throw new ActionError("This tournament only takes pre-made teams.")

    const [registered] = await tx
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(eq(registrations.tournamentId, t.id), eq(registrations.userId, player.userId), activeRegistration(now))
      )
      .limit(1)
    if (registered) throw new ActionError("You're already registered for this tournament.")

    await assertCanRegister(tx, player.userId, t, now)

    const [mine] = await tx
      .select({ id: waitlistEntries.id })
      .from(waitlistEntries)
      .where(and(eq(waitlistEntries.tournamentId, t.id), eq(waitlistEntries.userId, player.userId)))
      .limit(1)
    if (mine) return

    const occupancy = await getOccupancy(tx, t.id, now)
    if (canFit("player", { maxEntries: t.maxEntries, teamSize: rules.teamSize }, occupancy)) {
      throw new ActionError("There's still room, so you can register now.")
    }
    await tx.insert(waitlistEntries).values({ tournamentId: t.id, userId: player.userId })
  })
  const standing = await getWaitlistStanding(player.userId, tournamentId)
  if (!standing) throw new ActionError("We couldn't add you to the wait list. Please try again.")
  return standing
}

/** Takes a player off the wait list. If a spot was held for them, it goes to the next person. */
export async function leaveWaitlist(player: Player, tournamentId: string, now: Date) {
  const [left] = await db
    .delete(waitlistEntries)
    .where(and(eq(waitlistEntries.tournamentId, tournamentId), eq(waitlistEntries.userId, player.userId)))
    .returning({ offeredAt: waitlistEntries.offeredAt })
  if (left?.offeredAt) await fillOpenSpots(tournamentId, now)
}

/** The player's place in line (first is 1), or the spot held for them; null if they aren't on the list. */
export async function getWaitlistStanding(userId: string, tournamentId: string): Promise<WaitlistStanding | null> {
  const [mine] = await db
    .select()
    .from(waitlistEntries)
    .where(and(eq(waitlistEntries.tournamentId, tournamentId), eq(waitlistEntries.userId, userId)))
    .limit(1)
  if (!mine) return null
  if (mine.offerExpiresAt) return { position: 0, offerExpiresAt: mine.offerExpiresAt }
  const [ahead] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(waitlistEntries)
    .where(
      and(
        eq(waitlistEntries.tournamentId, tournamentId),
        isNull(waitlistEntries.offeredAt),
        // Compared in the database: a JS Date would drop the timestamp's microseconds.
        sql`(${waitlistEntries.createdAt}, ${waitlistEntries.id}) <= (select w.created_at, w.id from waitlist_entries w where w.id = ${mine.id})`
      )
    )
  return { position: ahead?.n ?? 1, offerExpiresAt: null }
}

type Letter =
  { kind: "registered"; userId: string; registrationId: string } | { kind: "offer"; userId: string; expiresAt: Date }

/**
 * Lets people from the wait list into the spots that are open, first come first served.
 * Free entry confirms them right away; a paid entry holds the spot for OFFER_HOURS
 * (or until the deadline) for them to register and pay. Offers nobody took are dropped
 * first, so the spot moves on. Run whenever a spot may have opened. Safe to run any time:
 * it locks the tournament and does nothing when there's no room.
 */
export async function fillOpenSpots(tournamentId: string, now: Date) {
  const letters = await db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId)).for("update").limit(1)
    if (!t || t.status !== "published" || now >= t.registrationDeadline) return []
    await tx
      .delete(waitlistEntries)
      .where(
        and(
          eq(waitlistEntries.tournamentId, t.id),
          isNotNull(waitlistEntries.offerExpiresAt),
          lt(waitlistEntries.offerExpiresAt, now)
        )
      )

    const capacity = { maxEntries: t.maxEntries, teamSize: t.rules.teamSize }
    const out: Letter[] = []
    for (;;) {
      if (!canFit("player", capacity, await getOccupancy(tx, t.id, now))) break
      const [next] = await tx
        .select()
        .from(waitlistEntries)
        .where(and(eq(waitlistEntries.tournamentId, t.id), isNull(waitlistEntries.offeredAt)))
        .orderBy(asc(waitlistEntries.createdAt), asc(waitlistEntries.id))
        .limit(1)
      if (!next) break

      // Someone who got in another way (or can't play anymore) just leaves the list.
      const [already] = await tx
        .select({ id: registrations.id })
        .from(registrations)
        .where(
          and(eq(registrations.tournamentId, t.id), eq(registrations.userId, next.userId), activeRegistration(now))
        )
        .limit(1)
      let snapshot = null
      if (!already) {
        try {
          // Frozen now, so their seed uses their rank today, not when they joined the list.
          snapshot = await assertCanRegister(tx, next.userId, t, now)
        } catch (error) {
          if (!(error instanceof ActionError)) throw error
        }
      }
      if (!snapshot) {
        await tx.delete(waitlistEntries).where(eq(waitlistEntries.id, next.id))
        continue
      }

      if (t.entryFeeCents === 0) {
        const [registration] = await tx
          .insert(registrations)
          .values({
            tournamentId: t.id,
            userId: next.userId,
            status: "confirmed",
            mode: "solo",
            profileSnapshot: snapshot,
            confirmedAt: now,
          })
          .returning({ id: registrations.id })
        await tx.delete(waitlistEntries).where(eq(waitlistEntries.id, next.id))
        out.push({ kind: "registered", userId: next.userId, registrationId: registration.id })
      } else {
        const expiresAt = new Date(Math.min(now.getTime() + OFFER_HOURS * 3_600_000, t.registrationDeadline.getTime()))
        await tx
          .update(waitlistEntries)
          .set({ offeredAt: now, offerExpiresAt: expiresAt })
          .where(eq(waitlistEntries.id, next.id))
        out.push({ kind: "offer", userId: next.userId, expiresAt })
      }
    }
    return out
  })
  if (letters.length) await sendLetters(tournamentId, letters)
  return letters.length
}

/** Runs fillOpenSpots for every open tournament with a wait list (housekeeping). */
export async function fillAllOpenSpots(now: Date) {
  const rows = await db
    .selectDistinct({ id: waitlistEntries.tournamentId })
    .from(waitlistEntries)
    .innerJoin(tournaments, eq(tournaments.id, waitlistEntries.tournamentId))
    .where(and(eq(tournaments.status, "published"), sql`${tournaments.registrationDeadline} > ${now}`))
    .limit(100)
  let filled = 0
  for (const row of rows) {
    try {
      filled += await fillOpenSpots(row.id, now)
    } catch (error) {
      console.error("[waitlist] Couldn't fill open spots for tournament", row.id, error)
    }
  }
  return filled
}

async function sendLetters(tournamentId: string, letters: Letter[]) {
  const [t] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1)
  if (!t) return
  const timezone = await getAppTimezone()
  const when = formatDateTime(t.startsAt, timezone)
  for (const letter of letters) {
    const [person] = await db
      .select({ email: user.email, name: user.name })
      .from(user)
      .where(eq(user.id, letter.userId))
      .limit(1)
    if (!person) continue
    const firstName = person.name.trim().split(/\s+/)[0] || person.name
    const registered = letter.kind === "registered"
    const path = registered ? `/me/tournaments/${t.slug}` : `/tournaments/${t.slug}/register`
    const holdUntil = letter.kind === "offer" ? formatDateTime(letter.expiresAt, timezone) : null
    const subject = registered ? `A spot opened: you're in ${t.name}` : `A spot opened in ${t.name}`
    await notify({
      userId: letter.userId,
      kind: "registration",
      title: subject,
      body: registered
        ? `Someone dropped out and you were next on the wait list. You're registered. ${when}.`
        : `Someone dropped out and you were next on the wait list. Register and pay by ${holdUntil} to take the spot.`,
      href: path,
      email: {
        to: person.email,
        subject,
        react: WaitlistSpotEmail({
          name: firstName,
          tournamentName: t.name,
          when,
          registered,
          holdUntil,
          fee: formatMoney(t.entryFeeCents),
          joinDetails: registered ? t.onlineDetails : null,
          url: `${env.APP_URL}${path}`,
          appUrl: env.APP_URL,
        }),
      },
    })
  }
}
