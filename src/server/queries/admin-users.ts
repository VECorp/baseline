import "server-only"

import { and, asc, count, desc, eq, gt, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { io } from "next/cache"

import { ADMIN_ROLES } from "@/lib/roles"
import { db } from "@/lib/db"
import { banAppeals, bans, hostMembers, hosts, playerProfiles, playerGames, skillLevels, user } from "@/lib/db/schema"
import { requireAdmin } from "@/server/session"
import { getGame } from "./game"
import { getGameProfiles } from "./profile"
import { containsPattern } from "./search"
import { isBanned } from "@/lib/players/ban"

export const USER_FILTERS = ["all", "pending", "admins", "incomplete", "banned", "appeals"] as const
export type UserFilter = (typeof USER_FILTERS)[number]
export const USERS_PAGE_SIZE = 25

export type AdminUserRow = {
  id: string
  name: string
  email: string
  emailVerified: boolean
  role: string
  banned: boolean
  createdAt: Date
  handle: string | null
  photoUrl: string | null
  completed: boolean
  /** An admin approved them, so they can sign up for tournaments. */
  approved: boolean
  /** Their rating, once they've added it. */
  rank: string | null
}

export async function listUsersForAdmin({ q, filter, page }: { q: string; filter: UserFilter; page: number }) {
  await io()
  await requireAdmin()
  const conditions: SQL[] = []
  const term = q.trim()
  if (term) {
    const pattern = containsPattern(term)
    conditions.push(or(ilike(user.name, pattern), ilike(user.email, pattern), ilike(playerProfiles.handle, pattern))!)
  }
  if (filter === "pending") conditions.push(isNotNull(playerProfiles.completedAt), isNull(playerProfiles.approvedAt))
  if (filter === "admins") conditions.push(inArray(user.role, ADMIN_ROLES))
  if (filter === "incomplete") conditions.push(isNull(playerProfiles.completedAt))
  if (filter === "appeals") {
    conditions.push(
      sql`exists (select 1 from ${banAppeals} join ${bans} on ${bans.id} = ${banAppeals.banId}
        where ${bans.userId} = ${user.id} and ${banAppeals.status} = 'pending')`
    )
  }
  if (filter === "banned") {
    conditions.push(eq(user.banned, true), or(isNull(user.banExpires), gt(user.banExpires, new Date()))!)
  }
  const where = conditions.length ? and(...conditions) : undefined

  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        banned: user.banned,
        banExpires: user.banExpires,
        createdAt: user.createdAt,
        handle: playerProfiles.handle,
        photoUrl: playerProfiles.photoUrl,
        completedAt: playerProfiles.completedAt,
        approvedAt: playerProfiles.approvedAt,
        rank: skillLevels.label,
      })
      .from(user)
      .leftJoin(playerProfiles, eq(playerProfiles.userId, user.id))
      // A player has at most one row: their Tennis details.
      .leftJoin(playerGames, eq(playerGames.userId, user.id))
      .leftJoin(skillLevels, eq(skillLevels.id, playerGames.skillLevelId))
      .where(where)
      .orderBy(desc(user.createdAt), asc(user.id))
      .limit(USERS_PAGE_SIZE)
      .offset((page - 1) * USERS_PAGE_SIZE),
    db.select({ n: count() }).from(user).leftJoin(playerProfiles, eq(playerProfiles.userId, user.id)).where(where),
  ])

  return {
    total: total.n,
    rows: rows.map(({ completedAt, approvedAt, banned, banExpires, ...row }): AdminUserRow => ({
      ...row,
      banned: isBanned({ banned, banExpires }),
      completed: completedAt !== null,
      approved: approvedAt !== null,
    })),
  }
}

export async function getUserForAdmin(userId: string) {
  await io()
  await requireAdmin()
  const [account] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      role: user.role,
      banned: user.banned,
      banReason: user.banReason,
      banExpires: user.banExpires,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  if (!account) return null
  const [profile] = await db.select().from(playerProfiles).where(eq(playerProfiles.userId, userId)).limit(1)
  const [games, game] = await Promise.all([getGameProfiles([userId]), getGame()])
  // The hosts they're on the team of, or invited to.
  const hostRows = await db
    .select({
      handle: hosts.handle,
      name: hosts.name,
      avatarUrl: hosts.avatarUrl,
      status: hosts.status,
      role: hostMembers.role,
      acceptedAt: hostMembers.acceptedAt,
    })
    .from(hostMembers)
    .innerJoin(hosts, eq(hosts.id, hostMembers.hostId))
    .where(eq(hostMembers.userId, userId))
    .orderBy(asc(hosts.name))
  return {
    account,
    profile: profile ?? null,
    /** Their Tennis details, if they've added them. */
    game: games.get(userId) ?? null,
    /** Every rank, lowest first. */
    ranks: game.skillLevels,
    hosts: hostRows,
  }
}

export type BanRecord = {
  id: string
  reason: string
  createdAt: Date
  /** Null: until it's lifted. */
  expiresAt: Date | null
  bannedBy: string | null
  liftedAt: Date | null
  liftedBy: string | null
  appeal: {
    id: string
    message: string
    status: "pending" | "accepted" | "rejected"
    createdAt: Date
    decidedAt: Date | null
    decidedBy: string | null
    reply: string | null
  } | null
}

/** Every ban an account has had, newest first, with who banned and lifted it and its appeal. */
export async function getBanHistory(userId: string): Promise<BanRecord[]> {
  await io()
  await requireAdmin()
  const banner = alias(user, "banner")
  const lifter = alias(user, "lifter")
  const decider = alias(user, "decider")
  const rows = await db
    .select({
      ban: bans,
      bannedBy: banner.name,
      liftedBy: lifter.name,
      appeal: banAppeals,
      decidedBy: decider.name,
    })
    .from(bans)
    .leftJoin(banner, eq(banner.id, bans.bannedBy))
    .leftJoin(lifter, eq(lifter.id, bans.liftedBy))
    .leftJoin(banAppeals, eq(banAppeals.banId, bans.id))
    .leftJoin(decider, eq(decider.id, banAppeals.decidedBy))
    .where(eq(bans.userId, userId))
    .orderBy(desc(bans.createdAt))
  return rows.map(({ ban, bannedBy, liftedBy, appeal, decidedBy }) => ({
    id: ban.id,
    reason: ban.reason,
    createdAt: ban.createdAt,
    expiresAt: ban.expiresAt,
    bannedBy,
    liftedAt: ban.liftedAt,
    liftedBy,
    appeal: appeal
      ? {
          id: appeal.id,
          message: appeal.message,
          status: appeal.status,
          createdAt: appeal.createdAt,
          decidedAt: appeal.decidedAt,
          decidedBy,
          reply: appeal.reply,
        }
      : null,
  }))
}
