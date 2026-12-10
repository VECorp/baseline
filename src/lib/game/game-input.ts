// Validation for the game settings admins edit (formats, court surfaces, ratings, hands),
// shared by the admin form and the server.
import { z } from "zod"

import { matchmakingConfigSchema } from "./config"

export const formatInputSchema = z.object({
  id: z.string().uuid().optional(),
  /** Lets court surfaces in the same form refer to this format before it's saved. Saved formats use their id. */
  key: z.string().min(1).max(64),
  name: z.string().trim().min(1, "Name the format").max(30),
  teamSize: z.coerce.number().int().min(1, "At least 1 player").max(20, "At most 20 players"),
  allowSolo: z.boolean(),
  allowTeams: z.boolean(),
  active: z.boolean(),
})

export const modeInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, "Name the court surface").max(30),
  description: z
    .string()
    .trim()
    .max(80, "Keep it under 80 characters")
    .nullish()
    .transform((v) => v || null),
  active: z.boolean(),
  /** Keys of the formats this mode is played in. */
  formatKeys: z.array(z.string()).min(1, "Pick at least one format").max(12),
})

export const skillLevelInputSchema = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().min(1, "Name the rating").max(30),
})

export const gameInputSchema = z
  .object({
    minAge: z.coerce.number().int().min(13, "Baseline accounts are 13+").max(99),
    formats: z.array(formatInputSchema).min(1, "Add at least one format").max(12),
    modes: z.array(modeInputSchema).max(12),
    skillLevels: z.array(skillLevelInputSchema).min(2, "Add at least two ratings").max(10),
    matchmaking: matchmakingConfigSchema,
    /** Playing hands players pick from on their card, e.g. Right-handed. */
    positions: z.array(z.string().trim().min(1).max(40)).max(20),
  })
  .superRefine((game, ctx) => {
    const formatNames = new Set<string>()
    const formatKeys = new Set<string>()
    game.formats.forEach((format, index) => {
      const key = format.name.toLowerCase()
      if (formatNames.has(key))
        ctx.addIssue({ code: "custom", path: ["formats", index, "name"], message: "Format names must be unique" })
      formatNames.add(key)
      if (formatKeys.has(format.key))
        ctx.addIssue({ code: "custom", path: ["formats", index, "key"], message: "Duplicate format key" })
      formatKeys.add(format.key)
      if (format.teamSize > 1 && !format.allowSolo && !format.allowTeams) {
        ctx.addIssue({
          code: "custom",
          path: ["formats", index, "allowTeams"],
          message: "Allow solo sign-ups, teams, or both",
        })
      }
    })
    const modeNames = new Set<string>()
    game.modes.forEach((mode, index) => {
      const key = mode.name.toLowerCase()
      if (modeNames.has(key))
        ctx.addIssue({ code: "custom", path: ["modes", index, "name"], message: "Court surface names must be unique" })
      modeNames.add(key)
      if (mode.formatKeys.some((formatKey) => !formatKeys.has(formatKey))) {
        ctx.addIssue({ code: "custom", path: ["modes", index, "formatKeys"], message: "Pick formats from this list" })
      }
    })
    const levelNames = new Set<string>()
    game.skillLevels.forEach((level, index) => {
      const key = level.label.toLowerCase()
      if (levelNames.has(key))
        ctx.addIssue({ code: "custom", path: ["skillLevels", index, "label"], message: "Ratings must be unique" })
      levelNames.add(key)
    })
  })

export type GameInput = z.infer<typeof gameInputSchema>
export type GameFormInput = z.input<typeof gameInputSchema>
