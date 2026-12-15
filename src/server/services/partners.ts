import "server-only"

import { and, count, eq, gte, inArray, isNotNull, lte, or, sql } from "drizzle-orm"

import { PlayAcceptedEmail, PlayRequestEmail } from "@/emails/partner-emails"
import { db } from "@/lib/db"
import { partnerListings, playRequests, playerGames, playerProfiles, skillLevels, user } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { milesBetween, type LatLng } from "@/lib/geo/distance"
import { zipLocation } from "@/lib/geo/zip"
import { MAX_OPEN_REQUESTS, type ListingValues, type SearchFilters } from "@/lib/partners/options"
import { ageOn } from "@/lib/players/profile-input"
import { ActionError } from "@/server/errors"
import { notify } from "./notify"

export const NEEDS_APPROVED_CARD = "Finish your player card and get approved first."

/** Only approved players can be listed or ask others to play. */
async function assertApprovedPlayer(userId: string) {
  const [profile] = await db
    .select({ approvedAt: playerProfiles.approvedAt })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
  if (!profile?.approvedAt) throw new ActionError(NEEDS_APPROVED_CARD)
}

/** Lists someone for Find a partner (or updates, or hides, their listing). */
export async function saveListing(userId: string, input: ListingValues) {
  await assertApprovedPlayer(userId)
  const where = zipLocation(input.zip)
  if (!where)
    throw new ActionError("We don't know that ZIP code. Check it and try again.", { zip: ["Unknown ZIP code."] })
  const values = { ...input, lat: where.lat, lng: where.lng }
  await db
    .insert(partnerListings)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: partnerListings.userId, set: values })
}

export type PartnerMatch = {
  userId: string
  fullName: string
  handle: string
  photoUrl: string | null
  age: number
  level: string | null
  miles: number
  travelMiles: number
  slots: (typeof partnerListings.$inferSelect)["slots"]
  playTypes: (typeof partnerListings.$inferSelect)["playTypes"]
  note: string | null
}

/**
 * Listed players near a point, closest first, with the filters applied.
 * A box around the point narrows the search in the database; exact miles are
 * worked out after.
 */
export async function findPartners(params: {
  origin: LatLng
  filters: SearchFilters
  excludeUserId: string | null
  now: Date
  limit?: number
}): Promise<PartnerMatch[]> {
  const { origin, filters, excludeUserId, now, limit = 50 } = params
  const miles = filters.miles
  const dLat = miles / 69
  const dLng = miles / (69 * Math.max(0.2, Math.cos((origin.lat * Math.PI) / 180)))

  const levels = await db
    .select({ id: skillLevels.id, label: skillLevels.label, rank: skillLevels.rank })
    .from(skillLevels)
  const rankOf = (label: string | undefined) => levels.find((l) => l.label === label)?.rank
  const minRank = rankOf(filters.minLevel)
  const maxRank = rankOf(filters.maxLevel)

  const rows = await db
    .select({
      userId: partnerListings.userId,
      lat: partnerListings.lat,
      lng: partnerListings.lng,
      travelMiles: partnerListings.travelMiles,
      slots: partnerListings.slots,
      playTypes: partnerListings.playTypes,
      note: partnerListings.note,
      fullName: playerProfiles.fullName,
      handle: playerProfiles.handle,
      photoUrl: playerProfiles.photoUrl,
      birthDate: playerProfiles.birthDate,
      level: skillLevels.label,
      levelRank: skillLevels.rank,
    })
    .from(partnerListings)
    .innerJoin(user, eq(user.id, partnerListings.userId))
    .innerJoin(playerProfiles, eq(playerProfiles.userId, partnerListings.userId))
    .leftJoin(playerGames, eq(playerGames.userId, partnerListings.userId))
    .leftJoin(skillLevels, eq(skillLevels.id, playerGames.skillLevelId))
    .where(
      and(
        eq(partnerListings.active, true),
        isNotNull(playerProfiles.approvedAt),
        sql`coalesce(${user.banned}, false) = false`,
        excludeUserId ? sql`${partnerListings.userId} <> ${excludeUserId}` : undefined,
        gte(partnerListings.lat, origin.lat - dLat),
        lte(partnerListings.lat, origin.lat + dLat),
        gte(partnerListings.lng, origin.lng - dLng),
        lte(partnerListings.lng, origin.lng + dLng),
        filters.play ? sql`${filters.play} = any(${partnerListings.playTypes})` : undefined,
        filters.slot ? sql`${filters.slot} = any(${partnerListings.slots})` : undefined,
        minRank !== undefined ? gte(skillLevels.rank, minRank) : undefined,
        maxRank !== undefined ? lte(skillLevels.rank, maxRank) : undefined
      )
    )
    .limit(500)

  return rows
    .map((r) => ({ ...r, miles: milesBetween(origin, r), age: ageOn(r.birthDate, now) }))
    .filter(
      (r) =>
        r.miles <= miles &&
        (filters.minAge === undefined || r.age >= filters.minAge) &&
        (filters.maxAge === undefined || r.age <= filters.maxAge)
    )
    .sort((a, b) => a.miles - b.miles)
    .slice(0, limit)
    .map((r) => ({
      userId: r.userId,
      fullName: r.fullName,
      handle: r.handle,
      photoUrl: r.photoUrl,
      age: r.age,
      level: r.level,
      miles: r.miles,
      travelMiles: r.travelMiles,
      slots: r.slots,
      playTypes: r.playTypes,
      note: r.note,
    }))
}

const nameOf = async (userId: string) => {
  const [row] = await db
    .select({ fullName: playerProfiles.fullName, name: user.name, email: user.email, phone: playerProfiles.phone })
    .from(user)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, user.id))
    .where(eq(user.id, userId))
  return row ? { name: row.fullName ?? row.name, email: row.email, phone: row.phone } : null
}

/** Asks a listed player to play. They see who asked; contact details are shared only if they say yes. */
export async function sendPlayRequest(params: {
  fromUserId: string
  toUserId: string
  when: string | null
  message: string | null
  now: Date
}) {
  const { fromUserId, toUserId, when, message, now } = params
  if (fromUserId === toUserId) throw new ActionError("That's you.")
  await assertApprovedPlayer(fromUserId)
  const [listing] = await db
    .select({ active: partnerListings.active })
    .from(partnerListings)
    .where(eq(partnerListings.userId, toUserId))
  if (!listing?.active) throw new ActionError("They aren't looking for partners right now.")

  const open = await db
    .select({ fromUserId: playRequests.fromUserId })
    .from(playRequests)
    .where(
      and(
        eq(playRequests.status, "requested"),
        or(
          and(eq(playRequests.fromUserId, fromUserId), eq(playRequests.toUserId, toUserId)),
          and(eq(playRequests.fromUserId, toUserId), eq(playRequests.toUserId, fromUserId))
        )
      )
    )
  if (open.some((r) => r.fromUserId === fromUserId))
    throw new ActionError("You already asked them. Give them time to answer.")
  if (open.length) throw new ActionError("They already asked you. Answer them under Requests.")
  const [waiting] = await db
    .select({ n: count() })
    .from(playRequests)
    .where(and(eq(playRequests.fromUserId, fromUserId), eq(playRequests.status, "requested")))
  if (waiting.n >= MAX_OPEN_REQUESTS)
    throw new ActionError(`You have ${MAX_OPEN_REQUESTS} requests waiting. Wait for answers, or cancel some.`)

  const inserted = await db
    .insert(playRequests)
    .values({ fromUserId, toUserId, when, message, createdAt: now })
    .onConflictDoNothing()
    .returning({ id: playRequests.id })
  if (!inserted.length) throw new ActionError("You already asked them. Give them time to answer.")

  const [from, to] = [await nameOf(fromUserId), await nameOf(toUserId)]
  if (!from || !to) return
  const url = `${env.APP_URL}/partners?tab=requests`
  await notify({
    userId: toUserId,
    kind: "partners",
    title: `${from.name} wants to play`,
    body: [when, message].filter(Boolean).join(" · ") || "Say yes to share contact details.",
    href: "/partners?tab=requests",
    email: {
      to: to.email,
      subject: `${from.name} wants to play tennis`,
      react: PlayRequestEmail({ name: to.name, fromName: from.name, when, message, url, appUrl: env.APP_URL }),
    },
  })
}

/** Answers a request. Saying yes shares both players' email and phone with each other. */
export async function answerPlayRequest(params: {
  id: string
  userId: string
  answer: "accepted" | "declined"
  now: Date
}) {
  const { id, userId, answer, now } = params
  const [row] = await db
    .update(playRequests)
    .set({ status: answer, respondedAt: now })
    .where(and(eq(playRequests.id, id), eq(playRequests.toUserId, userId), eq(playRequests.status, "requested")))
    .returning()
  if (!row) throw new ActionError("This request was already answered or canceled.")
  if (answer !== "accepted") return
  const [asker, partner] = [await nameOf(row.fromUserId), await nameOf(userId)]
  if (!asker || !partner) return
  const url = `${env.APP_URL}/partners?tab=requests`
  await notify({
    userId: row.fromUserId,
    kind: "partners",
    title: `${partner.name} said yes`,
    body: "Their contact details are under Requests.",
    href: "/partners?tab=requests",
    email: {
      to: asker.email,
      subject: `${partner.name} wants to play`,
      react: PlayAcceptedEmail({
        name: asker.name,
        partnerName: partner.name,
        partnerEmail: partner.email,
        partnerPhone: partner.phone,
        url,
        appUrl: env.APP_URL,
      }),
    },
  })
}

/** Takes back a request nobody answered yet. */
export async function cancelPlayRequest(params: { id: string; userId: string; now: Date }) {
  const [row] = await db
    .update(playRequests)
    .set({ status: "canceled", respondedAt: params.now })
    .where(
      and(
        eq(playRequests.id, params.id),
        eq(playRequests.fromUserId, params.userId),
        eq(playRequests.status, "requested")
      )
    )
    .returning({ id: playRequests.id })
  if (!row) throw new ActionError("This request was already answered.")
}

/** Listings by user, for showing who is listed (e.g. which results the viewer already asked). */
export async function openRequestTargets(fromUserId: string, toUserIds: string[]) {
  if (!toUserIds.length) return new Set<string>()
  const rows = await db
    .select({ toUserId: playRequests.toUserId })
    .from(playRequests)
    .where(
      and(
        eq(playRequests.fromUserId, fromUserId),
        eq(playRequests.status, "requested"),
        inArray(playRequests.toUserId, toUserIds)
      )
    )
  return new Set(rows.map((r) => r.toUserId))
}
