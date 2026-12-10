"use server"

import { and, eq, ne, sql } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"

import { db } from "@/lib/db"
import { playerProfiles, playerGames, skillLevels, games, user } from "@/lib/db/schema"
import { GAME } from "@/lib/game/league-of-legends"
import { basicsSchema, cardSchema, gameProfileSchema, handleSchema } from "@/lib/players/profile-input"
import { ActionError, userAction } from "@/server/action"
import { storeImage } from "@/server/images"
import { isHandleTaken, markProfileCompleteIfReady } from "@/server/services/profile"
import { checkRiotId, syncRiotProfile } from "@/server/services/riot"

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
  await db.transaction(async (tx) => {
    await tx
      .insert(playerProfiles)
      .values({ userId: current.id, ...values })
      .onConflictDoUpdate({ target: playerProfiles.userId, set: values })
    // Keep the account name (used in emails) in sync with the profile.
    await tx.update(user).set({ name: input.fullName }).where(eq(user.id, current.id))
    await markProfileCompleteIfReady(tx, current.id)
  })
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
        await markProfileCompleteIfReady(tx, user.id)
        return current?.photoKey
      })
  )
  refresh()
  return { photoUrl: stored.url }
})

/** Saves the player's League of Legends rank, main role and the year they started playing. */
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
  if (!game) throw new ActionError("League of Legends isn't set up yet. Please try again later.")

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
  if (!level) throw new ActionError("Pick your rank.", { skillLevelId: ["Pick your rank"] })
  // A role admins have since retired stays valid for players who already had it.
  if (!game.positions.includes(input.position) && existing?.position !== input.position) {
    throw new ActionError("Pick your main role.", { position: ["Pick your main role"] })
  }
  if (input.debutYear < Number(profile.birthDate.slice(0, 4))) {
    throw new ActionError("That's before you were born.", { debutYear: ["Before you were born"] })
  }

  // A Riot ID Riot doesn't know is a typo; one it does is saved the way Riot spells it.
  const check = await checkRiotId(input.riotId)
  if (check.kind === "missing") {
    throw new ActionError("Riot doesn't know that Riot ID.", {
      riotId: ["Riot doesn't know that Riot ID. Check it in your League client, under your name."],
    })
  }
  if (check.kind === "found") input.riotId = check.riotId

  // One player per Riot ID, whatever its case (the unique index says the same).
  const [owner] = await db
    .select({ userId: playerGames.userId })
    .from(playerGames)
    .where(and(sql`lower(${playerGames.riotId}) = lower(${input.riotId})`, ne(playerGames.userId, user.id)))
    .limit(1)
  if (owner) {
    throw new ActionError("Another player already has that Riot ID.", {
      riotId: ["Another player already has that Riot ID"],
    })
  }

  const values = {
    riotId: input.riotId,
    debutYear: input.debutYear,
    // A rank an admin set can't be changed back by the player.
    skillLevelId: existing?.skillSetByAdmin ? existing.skillLevelId : input.skillLevelId,
    position: input.position,
  }
  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(playerGames)
        .values({ userId: user.id, gameId: game.id, ...values })
        .onConflictDoUpdate({ target: [playerGames.userId, playerGames.gameId], set: values })
      await markProfileCompleteIfReady(tx, user.id)
    })
  } catch (error) {
    // Someone else saved the same Riot ID a moment ago.
    if (violates(error, "player_games_riot_id_idx")) {
      throw new ActionError("Another player already has that Riot ID.", {
        riotId: ["Another player already has that Riot ID"],
      })
    }
    throw error
  }
  // Their real rank, record and champions, right away when Riot answers (the daily refresh catches up otherwise).
  try {
    await syncRiotProfile(user.id)
  } catch (error) {
    console.error("[riot] Couldn't fetch after saving", user.id, error instanceof Error ? error.message : error)
  }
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

/** Whether a database error (possibly wrapped by Drizzle) broke this unique index or constraint. */
function violates(error: unknown, constraint: string) {
  for (
    let e = error as { code?: string; constraint?: string; cause?: unknown } | undefined;
    e;
    e = e.cause as typeof e
  ) {
    if (e.code === "23505" && e.constraint === constraint) return true
  }
  return false
}
