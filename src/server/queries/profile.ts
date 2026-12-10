import "server-only"

import { eq, inArray } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { account, playerProfiles, playerGames, skillLevels } from "@/lib/db/schema"
import type { CardTheme } from "@/lib/players/profile-input"

export type ProfileSummary = {
  handle: string
  fullName: string
  photoUrl: string | null
  completed: boolean
  /** An admin approved them, so they can sign up for tournaments. */
  approved: boolean
}

export async function getProfileSummary(userId: string): Promise<ProfileSummary | null> {
  await io()
  const [row] = await db
    .select({
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
      completedAt: playerProfiles.completedAt,
      approvedAt: playerProfiles.approvedAt,
    })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
    .limit(1)
  if (!row) return null
  return {
    handle: row.handle,
    fullName: row.fullName,
    photoUrl: row.photoUrl,
    completed: row.completedAt !== null,
    approved: row.approvedAt !== null,
  }
}

/** A player's tennis details: their rating, the hand they play with, their backhand and when they started. */
export type GameProfile = {
  skillLevelId: string
  /** The rating's name, e.g. "3.5". */
  skillLabel: string
  /** An admin set the rating; the player can no longer change it. */
  skillSetByAdmin: boolean
  /** The hand they play with, e.g. "Left-handed". */
  position: string | null
  /** "One-handed" or "Two-handed". */
  backhand: string | null
  debutYear: number
}

/** Each player's tennis details, for those who've added them. */
export async function getGameProfiles(userIds: string[]): Promise<Map<string, GameProfile>> {
  if (!userIds.length) return new Map()
  const rows = await db
    .select({
      userId: playerGames.userId,
      skillLevelId: playerGames.skillLevelId,
      skillLabel: skillLevels.label,
      skillSetByAdmin: playerGames.skillSetByAdmin,
      position: playerGames.position,
      backhand: playerGames.backhand,
      debutYear: playerGames.debutYear,
    })
    .from(playerGames)
    .innerJoin(skillLevels, eq(skillLevels.id, playerGames.skillLevelId))
    .where(inArray(playerGames.userId, userIds))
  return new Map(rows.map(({ userId, ...game }) => [userId, game]))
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
  /** When an admin approved them (they can then sign up for tournaments); null while they wait. */
  approvedAt: Date | null
  /** Null until they've added their rating and playing style. */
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
    approvedAt: profile.approvedAt,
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
