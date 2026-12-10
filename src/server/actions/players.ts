"use server"

import { z } from "zod"

import { publicAction } from "@/server/action"
import { searchPublicPlayers } from "@/server/queries/players"

export const searchPlayers = publicAction(
  z.object({ q: z.string().trim().min(1).max(60), exclude: z.string().max(40).optional() }),
  async ({ q, exclude }) => searchPublicPlayers(q, { exclude })
)
