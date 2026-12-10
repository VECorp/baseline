import "server-only"

import { and, asc, ilike, or, sql } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { playerProfiles } from "@/lib/db/schema"
import type { PlayerCardData } from "@/lib/players/card"
import { buildCardData } from "./cards"
import { getPlayerCardExtras } from "./player-stats"
import { getGameProfiles } from "./profile"
import { containsPattern } from "./search"
import { isPublicPlayer } from "./public-players"

export type PublicPlayer = {
  userId: string
  handle: string
  card: PlayerCardData
  memberSince: Date
}

/** A completed player profile by handle (case-insensitive), as the public sees it. */
export async function getPublicPlayer(handle: string): Promise<PublicPlayer | null> {
  await io()
  const asOf = new Date()
  const [profile] = await db
    .select()
    .from(playerProfiles)
    .where(and(sql`lower(${playerProfiles.handle}) = lower(${handle})`, isPublicPlayer()))
    .limit(1)
  if (!profile) return null

  const [games, extras] = await Promise.all([getGameProfiles([profile.userId]), getPlayerCardExtras(profile.userId)])

  return {
    userId: profile.userId,
    handle: profile.handle,
    memberSince: profile.createdAt,
    card: buildCardData({ ...profile, game: games.get(profile.userId) ?? null }, asOf, extras),
  }
}

export type PlayerOption = { handle: string; fullName: string; nickname: string | null; photoUrl: string | null }

/** Public players matching a name, handle or nickname (for pickers). */
export async function searchPublicPlayers(
  query: string,
  { exclude, limit = 8 }: { exclude?: string; limit?: number } = {}
) {
  await io()
  const pattern = containsPattern(query)
  return db
    .select({
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      nickname: playerProfiles.nickname,
      photoUrl: playerProfiles.photoUrl,
    })
    .from(playerProfiles)
    .where(
      and(
        isPublicPlayer(),
        or(
          ilike(playerProfiles.fullName, pattern),
          ilike(playerProfiles.handle, pattern),
          ilike(playerProfiles.nickname, pattern)
        ),
        exclude ? sql`lower(${playerProfiles.handle}) <> lower(${exclude})` : undefined
      )
    )
    .orderBy(asc(playerProfiles.fullName))
    .limit(limit)
}

/** A few public players to start a picker with, before the visitor types anything. */
export async function listPlayerOptions(limit = 8): Promise<PlayerOption[]> {
  await io()
  return db
    .select({
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      nickname: playerProfiles.nickname,
      photoUrl: playerProfiles.photoUrl,
    })
    .from(playerProfiles)
    .where(isPublicPlayer())
    .orderBy(asc(playerProfiles.fullName))
    .limit(limit)
}
