import "server-only"

import { asc, desc, eq, inArray, or } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { partnerListings, playRequests, playerProfiles, skillLevels, user } from "@/lib/db/schema"
import { zipLocation } from "@/lib/geo/zip"
import type { SearchFilters } from "@/lib/partners/options"
import { findPartners, openRequestTargets, type PartnerMatch } from "@/server/services/partners"
import { getGameId } from "./game"
import { getPlayerRatings } from "./ratings"

export type MyListing = typeof partnerListings.$inferSelect

export async function getMyListing(userId: string): Promise<MyListing | null> {
  await io()
  const [row] = await db.select().from(partnerListings).where(eq(partnerListings.userId, userId))
  return row ?? null
}

/** The NTRP levels, lowest first, for the level filter. */
export async function getLevelLabels(): Promise<string[]> {
  await io()
  const gameId = await getGameId()
  const rows = await db
    .select({ label: skillLevels.label })
    .from(skillLevels)
    .where(eq(skillLevels.gameId, gameId))
    .orderBy(asc(skillLevels.rank))
  return rows.map((r) => r.label)
}

export type PartnerResult = PartnerMatch & { rating: number | null; asked: boolean }

export type PartnerSearch =
  | { status: "no-origin" }
  | { status: "unknown-zip"; zip: string }
  | { status: "ok"; zip: string; results: PartnerResult[] }

/**
 * Players near the ZIP code in the filters, or near the viewer's own listing.
 * Without either there's nowhere to search from.
 */
export async function searchPartners(
  viewerId: string | null,
  filters: SearchFilters,
  listing: MyListing | null
): Promise<PartnerSearch> {
  await io()
  const zip = filters.zip ?? listing?.zip
  if (!zip) return { status: "no-origin" }
  const origin = filters.zip ? zipLocation(filters.zip) : { lat: listing!.lat, lng: listing!.lng }
  if (!origin) return { status: "unknown-zip", zip }
  const matches = await findPartners({ origin, filters, excludeUserId: viewerId, now: new Date() })
  const ids = matches.map((m) => m.userId)
  const [ratings, asked] = await Promise.all([
    getPlayerRatings(ids),
    viewerId ? openRequestTargets(viewerId, ids) : Promise.resolve(new Set<string>()),
  ])
  return {
    status: "ok",
    zip,
    results: matches.map((m) => ({ ...m, rating: ratings.get(m.userId)?.rating ?? null, asked: asked.has(m.userId) })),
  }
}

export type RequestView = {
  id: string
  direction: "in" | "out"
  status: (typeof playRequests.$inferSelect)["status"]
  when: string | null
  message: string | null
  createdAt: string
  other: {
    userId: string
    name: string
    handle: string | null
    photoUrl: string | null
    /** Shared only once the request is accepted. */
    email: string | null
    phone: string | null
  }
}

/** Someone's requests, both ways: waiting ones first, then the latest answered. */
export async function getMyRequests(userId: string): Promise<RequestView[]> {
  await io()
  const rows = await db
    .select()
    .from(playRequests)
    .where(or(eq(playRequests.fromUserId, userId), eq(playRequests.toUserId, userId)))
    .orderBy(desc(playRequests.createdAt))
    .limit(60)
  const others = [...new Set(rows.map((r) => (r.fromUserId === userId ? r.toUserId : r.fromUserId)))]
  const people = others.length
    ? await db
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          fullName: playerProfiles.fullName,
          handle: playerProfiles.handle,
          photoUrl: playerProfiles.photoUrl,
          phone: playerProfiles.phone,
        })
        .from(user)
        .leftJoin(playerProfiles, eq(playerProfiles.userId, user.id))
        .where(inArray(user.id, others))
    : []
  const views = rows.map((r): RequestView => {
    const otherId = r.fromUserId === userId ? r.toUserId : r.fromUserId
    const p = people.find((x) => x.id === otherId)
    const shared = r.status === "accepted"
    return {
      id: r.id,
      direction: r.fromUserId === userId ? "out" : "in",
      status: r.status,
      when: r.when,
      message: r.message,
      createdAt: r.createdAt.toISOString(),
      other: {
        userId: otherId,
        name: p?.fullName ?? p?.name ?? "A player",
        handle: p?.handle ?? null,
        photoUrl: p?.photoUrl ?? null,
        email: shared ? (p?.email ?? null) : null,
        phone: shared ? (p?.phone ?? null) : null,
      },
    }
  })
  return views.sort((a, b) => Number(b.status === "requested") - Number(a.status === "requested"))
}

/** How many requests are waiting for this person's answer. */
export async function countIncomingRequests(userId: string) {
  return (await getMyRequests(userId)).filter((r) => r.direction === "in" && r.status === "requested").length
}

/** Whether someone can be listed and ask others to play (an approved player card). */
export async function canFindPartners(userId: string): Promise<boolean> {
  await io()
  const [row] = await db
    .select({ approvedAt: playerProfiles.approvedAt })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
  return Boolean(row?.approvedAt)
}
