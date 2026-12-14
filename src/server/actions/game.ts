"use server"

import { refresh } from "next/cache"

import { db } from "@/lib/db"
import { gameInputSchema } from "@/lib/game/game-input"
import { adminAction } from "@/server/action"
import { ensureGame, saveGame } from "@/server/services/game"
import { replayGameRatings } from "@/server/services/ratings"

/** Saves tennis settings: formats, court surfaces, ratings, hands and matchmaking. */
export const updateGame = adminAction(gameInputSchema, async (input) => {
  await db.transaction(async (tx) => {
    const gameId = await ensureGame(tx)
    await saveGame(tx, gameId, input)
    // Matchmaking weights and NTRP levels set where every Baseline Rating starts.
    await replayGameRatings(tx, gameId, new Date())
  })
  refresh()
})
