// Shape of the game configuration admins edit, shared by the database schema,
// the admin form and the bracket engine adapter.
import { z } from "zod"

export const ATTRIBUTE_KEYS = ["skill", "experience"] as const
export type AttributeKey = (typeof ATTRIBUTE_KEYS)[number]

export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  skill: "Rating",
  experience: "Experience",
}

export const matchmakingConfigSchema = z.object({
  /** Importance of each attribute for seeding and team balancing, 0 (ignored) to 5. */
  weights: z.object({
    skill: z.number().min(0).max(5),
    experience: z.number().min(0).max(5),
  }),
})
export type MatchmakingConfig = z.infer<typeof matchmakingConfigSchema>

export const DEFAULT_MATCHMAKING: MatchmakingConfig = { weights: { skill: 5, experience: 2 } }
