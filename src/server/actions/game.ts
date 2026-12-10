"use server"

import { refresh } from "next/cache"

import { db } from "@/lib/db"
import { gameInputSchema } from "@/lib/game/game-input"
import { adminAction } from "@/server/action"
import { ensureGame, saveGame } from "@/server/services/game"

/** Saves League of Legends' settings: formats, game modes, ranks, roles and matchmaking. */
export const updateGame = adminAction(gameInputSchema, async (input) => {
  await db.transaction(async (tx) => saveGame(tx, await ensureGame(tx), input))
  refresh()
})
