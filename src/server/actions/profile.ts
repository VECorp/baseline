"use server"

import { and, eq } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"

import { db } from "@/lib/db"
import { playerProfiles, playerGames, skillLevels, games, user } from "@/lib/db/schema"
import { GAME } from "@/lib/game/tennis"
import { basicsSchema, cardSchema, gameProfileSchema, handleSchema } from "@/lib/players/profile-input"
import { ActionError, userAction } from "@/server/action"
import { storeImage } from "@/server/images"
import { notifyAdminsOfWaitingPlayer } from "@/server/services/approvals"
import { isHandleTaken, markProfileCompleteIfReady } from "@/server/services/profile"
import { replayGameRatings } from "@/server/services/ratings"

export const checkHandle = userAction(z.object({ handle: z.string() }), async ({ handle }, { user }) => {
  const parsed = handleSchema.safeParse(handle)
  if (!parsed.success) return { available: false, reason: parsed.error.issues[0]?.message ?? "Invalid handle" }
  const taken = await isHandleTaken(db, parsed.data, user.id)
  return { available: !taken, reason: taken ? "That handle is taken" : null }
})

export const saveBasics = userAction(basicsSchema, async (input, { user: current }) => {
  if (await isHandleTaken(db, input.handle, current.id)) {
    throw new ActionError("That handle is taken.", { handle: ["That handle is taken"] })
  }
  const values = {
    handle: input.handle,
    fullName: input.fullName,
    birthDate: input.birthDate,
    phone: input.phone,
    hometown: input.hometown,
  }
  const completed = await db.transaction(async (tx) => {
    await tx
      .insert(playerProfiles)
      .values({ userId: current.id, ...values })
      .onConflictDoUpdate({ target: playerProfiles.userId, set: values })
    // Keep the account name (used in emails) in sync with the profile.
    await tx.update(user).set({ name: input.fullName }).where(eq(user.id, current.id))
    return markProfileCompleteIfReady(tx, current.id)
  })
  if (completed) await notifyAdminsOfWaitingPlayer(current.id)
  refresh()
  return { handle: input.handle }
})

export const uploadPhoto = userAction(z.instanceof(FormData), async (formData, { user }) => {
  const file = formData.get("photo")
  if (!(file instanceof File) || file.size === 0) throw new ActionError("Choose a photo to upload.")

  const [profile] = await db
    .select({ userId: playerProfiles.userId })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, user.id))
    .limit(1)
  if (!profile) throw new ActionError("Fill in your basics first.")

  let completed = false
  const stored = await storeImage(
    file,
    { preset: "playerPhoto", key: `players/${user.id}/photo.webp`, noun: "photo" },
    (photo) =>
      db.transaction(async (tx) => {
        const [current] = await tx
          .select({ photoKey: playerProfiles.photoKey })
          .from(playerProfiles)
          .where(eq(playerProfiles.userId, user.id))
          .for("update")
          .limit(1)
        await tx
          .update(playerProfiles)
          .set({ photoUrl: photo.url, photoKey: photo.key })
          .where(eq(playerProfiles.userId, user.id))
        completed = await markProfileCompleteIfReady(tx, user.id)
        return current?.photoKey
      })
  )
  if (completed) await notifyAdminsOfWaitingPlayer(user.id)
  refresh()
  return { photoUrl: stored.url }
})

/** Saves the player's rating, hand, backhand and the year they started playing. */
export const saveGameProfile = userAction(gameProfileSchema, async (input, { user }) => {
  const [profile] = await db
    .select({ birthDate: playerProfiles.birthDate })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, user.id))
    .limit(1)
  if (!profile) throw new ActionError("Fill in your basics first.")
  const [game] = await db
    .select({ id: games.id, positions: games.positions })
    .from(games)
    .where(eq(games.slug, GAME.slug))
    .limit(1)
  if (!game) throw new ActionError("Tennis isn't set up yet. Please try again later.")

  const [[level], [existing]] = await Promise.all([
    db
      .select({ id: skillLevels.id })
      .from(skillLevels)
      .where(and(eq(skillLevels.id, input.skillLevelId), eq(skillLevels.gameId, game.id)))
      .limit(1),
    db
      .select()
      .from(playerGames)
      .where(and(eq(playerGames.userId, user.id), eq(playerGames.gameId, game.id)))
      .limit(1),
  ])
  if (!level) throw new ActionError("Pick your rating.", { skillLevelId: ["Pick your rating"] })
  // A hand admins have since retired stays valid for players who already had it.
  if (!game.positions.includes(input.position) && existing?.position !== input.position) {
    throw new ActionError("Pick the hand you play with.", { position: ["Pick the hand you play with"] })
  }
  if (input.debutYear < Number(profile.birthDate.slice(0, 4))) {
    throw new ActionError("That's before you were born.", { debutYear: ["Before you were born"] })
  }

  const values = {
    debutYear: input.debutYear,
    // A rating an admin set can't be changed back by the player.
    skillLevelId: existing?.skillSetByAdmin ? existing.skillLevelId : input.skillLevelId,
    position: input.position,
    backhand: input.backhand,
  }
  const completed = await db.transaction(async (tx) => {
    await tx
      .insert(playerGames)
      .values({ userId: user.id, gameId: game.id, ...values })
      .onConflictDoUpdate({ target: [playerGames.userId, playerGames.gameId], set: values })
    // The level and years playing set where the Baseline Rating starts.
    await replayGameRatings(tx, game.id, new Date())
    return markProfileCompleteIfReady(tx, user.id)
  })
  if (completed) await notifyAdminsOfWaitingPlayer(user.id)
  refresh()
  return { saved: true }
})

export const saveCard = userAction(cardSchema, async (input, { user }) => {
  const updated = await db
    .update(playerProfiles)
    .set({ nickname: input.nickname, bio: input.bio, cardTheme: input.cardTheme })
    .where(eq(playerProfiles.userId, user.id))
    .returning({ handle: playerProfiles.handle })
  if (!updated.length) throw new ActionError("Fill in your basics first.")
  refresh()
  return { handle: updated[0].handle }
})
