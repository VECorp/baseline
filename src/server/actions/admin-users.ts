"use server"

import { and, eq } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"

import { db } from "@/lib/db"
import { playerProfiles, playerGames, session, skillLevels, user } from "@/lib/db/schema"
import { basicsSchema } from "@/lib/players/profile-input"
import { deletePublicFile } from "@/lib/storage"
import { ActionError, adminAction, superAdminAction } from "@/server/action"
import { isHandleTaken } from "@/server/services/profile"
import { BAN_LENGTHS, type BanLength } from "@/lib/players/ban"
import { approvePlayer, revokeApproval } from "@/server/services/approvals"
import { banAccount, decideAppeal, liftBan } from "@/server/services/bans"
import { replayGameRatings } from "@/server/services/ratings"

export const adminUpdateBasics = adminAction(
  z.object({ userId: z.string().min(1), basics: basicsSchema }),
  async ({ userId, basics }) => {
    if (await isHandleTaken(db, basics.handle, userId)) {
      throw new ActionError("That handle is taken.", { handle: ["That handle is taken"] })
    }
    const updated = await db.transaction(async (tx) => {
      const rows = await tx
        .update(playerProfiles)
        .set({
          handle: basics.handle,
          fullName: basics.fullName,
          birthDate: basics.birthDate,
          phone: basics.phone,
          hometown: basics.hometown,
        })
        .where(eq(playerProfiles.userId, userId))
        .returning({ handle: playerProfiles.handle })
      if (rows.length) await tx.update(user).set({ name: basics.fullName }).where(eq(user.id, userId))
      return rows
    })
    if (!updated.length) throw new ActionError("This player hasn't created a profile yet.")
    refresh()
    return { handle: updated[0].handle }
  }
)

/** Approves a new player's card, so they can sign up for tournaments. */
export const adminApprovePlayer = adminAction(
  z.object({ userId: z.string().min(1) }),
  async ({ userId }, { user: admin }) => {
    await approvePlayer(userId, admin.id)
    refresh()
    return { approved: true }
  }
)

/** Takes a player's approval back. They keep the tournaments they're already in but can't sign up for more. */
export const adminRevokeApproval = adminAction(z.object({ userId: z.string().min(1) }), async ({ userId }) => {
  await revokeApproval(userId)
  refresh()
  return { approved: false }
})

/** Corrects a player's rating. A locked rank can't be changed back by the player. */
export const adminSetRank = adminAction(
  z.object({ userId: z.string().min(1), skillLevelId: z.uuid(), locked: z.boolean() }),
  async ({ userId, skillLevelId, locked }) => {
    const [level] = await db
      .select({ gameId: skillLevels.gameId })
      .from(skillLevels)
      .where(eq(skillLevels.id, skillLevelId))
      .limit(1)
    if (!level) throw new ActionError("That rating doesn't exist anymore. Please refresh and try again.")
    const updated = await db
      .update(playerGames)
      .set({ skillLevelId, skillSetByAdmin: locked })
      .where(and(eq(playerGames.userId, userId), eq(playerGames.gameId, level.gameId)))
      .returning({ userId: playerGames.userId })
    if (!updated.length) throw new ActionError("This player hasn't added their rating yet.")
    // Their Baseline Rating starts from the corrected level.
    await db.transaction((tx) => replayGameRatings(tx, level.gameId, new Date()))
    refresh()
    return { skillLevelId }
  }
)

/**
 * Makes someone an admin or takes it away. Only the super admin decides who's
 * an admin, and a super admin's own role only changes from the command line.
 */
export const adminSetRole = superAdminAction(
  z.object({ userId: z.string().min(1), role: z.enum(["user", "admin"]) }),
  async ({ userId, role }, { user: current }) => {
    if (userId === current.id) throw new ActionError("You can't change your own role.")
    await db.transaction(async (tx) => {
      const [target] = await tx.select({ role: user.role }).from(user).where(eq(user.id, userId)).for("update")
      if (!target) throw new ActionError("That account doesn't exist anymore.")
      if (target.role === "superadmin") throw new ActionError("A super admin's role can't be changed here.")
      if (target.role === role) return
      await tx.update(user).set({ role }).where(eq(user.id, userId))
      // Sign them out everywhere so the new role applies immediately (sessions cache roles).
      await tx.delete(session).where(eq(session.userId, userId))
    })
    refresh()
    return { role }
  }
)

/**
 * Bans an account: they're signed out everywhere, can't sign in until it ends (a timed ban
 * lifts itself), and their profile disappears from the site. Only a super admin bans, and a
 * super admin can't be banned.
 */
export const banUser = superAdminAction(
  z.object({
    userId: z.string().min(1),
    reason: z.string().trim().min(3, "Say why").max(500),
    length: z.enum(Object.keys(BAN_LENGTHS) as [BanLength, ...BanLength[]]),
  }),
  async ({ userId, reason, length }, { user: current }) => {
    if (userId === current.id) throw new ActionError("You can't ban yourself.")
    const days = BAN_LENGTHS[length]
    const banExpires = days === null ? null : new Date(Date.now() + days * 86_400_000)
    await db.transaction(async (tx) => {
      const [target] = await tx.select({ role: user.role }).from(user).where(eq(user.id, userId)).for("update")
      if (!target) throw new ActionError("That account doesn't exist anymore.")
      if (target.role === "superadmin") throw new ActionError("A super admin can't be banned.")
      await banAccount(tx, { userId, reason, expiresAt: banExpires, by: current.id })
    })
    refresh()
    return { banExpires }
  }
)

/** Lifts a ban early. */
export const unbanUser = superAdminAction(
  z.object({ userId: z.string().min(1) }),
  async ({ userId }, { user: current }) => {
    const [target] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId)).limit(1)
    if (!target) throw new ActionError("That account doesn't exist anymore.")
    await db.transaction((tx) => liftBan(tx, { userId, by: current.id }))
    refresh()
    return { unbanned: true }
  }
)

/** Accepts a ban appeal (the ban is lifted) or turns it down; the player is emailed either way. */
export const decideBanAppeal = superAdminAction(
  z.object({ appealId: z.uuid(), accept: z.boolean(), reply: z.string().trim().max(1000).default("") }),
  async ({ appealId, accept, reply }, { user: current }) => {
    const result = await decideAppeal({ appealId, accept, reply, by: current.id })
    refresh()
    return result
  }
)

/** Moderation: removes a player's photo (a photo is optional, so their profile stays complete). */
export const adminRemovePhoto = adminAction(z.object({ userId: z.string().min(1) }), async ({ userId }) => {
  const [profile] = await db
    .select({ photoKey: playerProfiles.photoKey })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
    .limit(1)
  if (!profile) throw new ActionError("This player hasn't created a profile yet.")
  await db.update(playerProfiles).set({ photoUrl: null, photoKey: null }).where(eq(playerProfiles.userId, userId))
  await deletePublicFile(profile.photoKey)
  refresh()
  return { removed: true }
})
