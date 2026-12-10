import "server-only"

import { and, eq, inArray } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { account, playerProfiles, playerGames, riotProfiles, skillLevels } from "@/lib/db/schema"
import type { CardTheme } from "@/lib/players/profile-input"
import type { RiotSummary } from "@/lib/riot/summary"

export type ProfileSummary = {
  handle: string
  fullName: string
  photoUrl: string | null
  completed: boolean
}

export async function getProfileSummary(userId: string): Promise<ProfileSummary | null> {
  await io()
  const [row] = await db
    .select({
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
      completedAt: playerProfiles.completedAt,
    })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
    .limit(1)
  if (!row) return null
  return { handle: row.handle, fullName: row.fullName, photoUrl: row.photoUrl, completed: row.completedAt !== null }
}

/** A player's League of Legends details: their Riot ID, rank, main role and when they started. */
export type GameProfile = {
  /** "GameName#TAG". Null for players who joined before Baseline asked for it. */
  riotId: string | null
  skillLevelId: string
  /** The rank's name, e.g. "Gold". */
  skillLabel: string
  /** An admin set the rank; the player can no longer change it. */
  skillSetByAdmin: boolean
  /** Main role, e.g. "Jungle". */
  position: string | null
  debutYear: number
  /** What Riot's API says about their account; null until it's been fetched (or Riot doesn't know it). */
  riot: RiotSummary | null
}

/** Each player's League of Legends details, for those who've added them. */
export async function getGameProfiles(userIds: string[]): Promise<Map<string, GameProfile>> {
  if (!userIds.length) return new Map()
  const rows = await db
    .select({
      userId: playerGames.userId,
      riotId: playerGames.riotId,
      skillLevelId: playerGames.skillLevelId,
      skillLabel: skillLevels.label,
      skillSetByAdmin: playerGames.skillSetByAdmin,
      position: playerGames.position,
      debutYear: playerGames.debutYear,
      riot: riotProfiles,
    })
    .from(playerGames)
    .innerJoin(skillLevels, eq(skillLevels.id, playerGames.skillLevelId))
    // Only what was fetched for the Riot ID they have now.
    .leftJoin(
      riotProfiles,
      and(eq(riotProfiles.userId, playerGames.userId), eq(riotProfiles.riotId, playerGames.riotId))
    )
    .where(inArray(playerGames.userId, userIds))
  return new Map(rows.map(({ userId, riot, ...game }) => [userId, { ...game, riot: riotSummary(riot) }]))
}

function riotSummary(row: typeof riotProfiles.$inferSelect | null): RiotSummary | null {
  if (!row?.puuid) return null
  return {
    platform: row.platform,
    solo:
      row.soloTier && row.soloLp !== null && row.soloWins !== null && row.soloLosses !== null
        ? {
            tier: row.soloTier,
            division: row.soloDivision,
            lp: row.soloLp,
            wins: row.soloWins,
            losses: row.soloLosses,
          }
        : null,
    champions: row.topChampions,
    ddragonVersion: row.ddragonVersion,
  }
}

export type MyProfile = {
  handle: string
  fullName: string
  birthDate: string
  photoUrl: string | null
  phone: string | null
  hometown: string | null
  nickname: string | null
  bio: string | null
  cardTheme: CardTheme
  completedAt: Date | null
  /** Null until they've added their rank and role. */
  game: GameProfile | null
}

/** The signed-in player's own profile, for onboarding and editing. */
export async function getMyProfile(userId: string): Promise<MyProfile | null> {
  await io()
  const [profile] = await db.select().from(playerProfiles).where(eq(playerProfiles.userId, userId)).limit(1)
  if (!profile) return null
  const games = await getGameProfiles([userId])
  return {
    handle: profile.handle,
    fullName: profile.fullName,
    birthDate: profile.birthDate,
    photoUrl: profile.photoUrl,
    phone: profile.phone,
    hometown: profile.hometown,
    nickname: profile.nickname,
    bio: profile.bio,
    cardTheme: profile.cardTheme,
    completedAt: profile.completedAt,
    game: games.get(userId) ?? null,
  }
}

/** The ways a user can sign in: a password, Google. */
export async function getSignInMethods(userId: string) {
  await io()
  const rows = await db.select({ providerId: account.providerId }).from(account).where(eq(account.userId, userId))
  const providers = new Set(rows.map((r) => r.providerId))
  return { hasPassword: providers.has("credential"), googleLinked: providers.has("google") }
}
