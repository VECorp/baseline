// Validation for the player profile, shared by onboarding/profile forms and the server.
import { z } from "zod"

import { BACKHANDS } from "@/lib/game/tennis"

export const MIN_ACCOUNT_AGE = 13

export const CARD_THEMES = ["classic", "gold", "hardwood", "ice", "neon", "turf"] as const
export type CardTheme = (typeof CARD_THEMES)[number]

const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{2,29}$/
const RESERVED_HANDLES = new Set([
  "admin",
  "api",
  "edit",
  "help",
  "login",
  "logout",
  "me",
  "new",
  "baseline",
  "player",
  "players",
  "settings",
  "sign-in",
  "sign-up",
  "signin",
  "signup",
  "support",
  "vs",
])

export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(HANDLE_RE, "3-30 characters: letters, numbers, - or _ (start with a letter or number)")
  .refine((handle) => !RESERVED_HANDLES.has(handle), "That handle is reserved")

/** Whole years between an ISO date (yyyy-mm-dd) and `asOf`. */
export function ageOn(birthDate: string, asOf: Date) {
  const [y, m, d] = birthDate.split("-").map(Number)
  let age = asOf.getFullYear() - y
  const beforeBirthday = asOf.getMonth() + 1 < m || (asOf.getMonth() + 1 === m && asOf.getDate() < d)
  if (beforeBirthday) age -= 1
  return age
}

export const basicsSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name").max(80),
  handle: handleSchema,
  birthDate: z.iso
    .date("Enter your birth date")
    .refine(
      (value) => ageOn(value, new Date()) >= MIN_ACCOUNT_AGE,
      `You need to be at least ${MIN_ACCOUNT_AGE} to use Baseline`
    )
    .refine((value) => ageOn(value, new Date()) <= 100, "Check your birth date"),
  phone: z
    .string()
    .trim()
    .max(30)
    .regex(/^[0-9+().\s-]*$/, "Use digits, spaces and + ( ) - only")
    .nullish()
    .transform((v) => v || null),
  hometown: z
    .string()
    .trim()
    .max(60)
    .nullish()
    .transform((v) => v || null),
})
export type BasicsInput = z.infer<typeof basicsSchema>
export type BasicsFormInput = z.input<typeof basicsSchema>

/** Nobody alive started playing tennis before this. */
export const FIRST_DEBUT_YEAR = 1950

/** A player's tennis details: NTRP rating, hand, backhand and the year they started playing. */
export const gameProfileSchema = z.object({
  skillLevelId: z.uuid({ error: "Pick your rating" }),
  position: z.string({ error: "Pick the hand you play with" }).trim().min(1, "Pick the hand you play with").max(40),
  backhand: z.enum(BACKHANDS, { error: "Pick your backhand" }),
  debutYear: z.coerce
    .number({ error: "Pick a year" })
    .int()
    .min(FIRST_DEBUT_YEAR, `Pick a year from ${FIRST_DEBUT_YEAR} on`)
    .max(new Date().getFullYear(), "That's in the future"),
})
export type GameProfileInput = z.infer<typeof gameProfileSchema>
export type GameProfileFormInput = z.input<typeof gameProfileSchema>

export const cardSchema = z.object({
  nickname: z
    .string()
    .trim()
    .max(24, "Keep it under 24 characters")
    .nullish()
    .transform((v) => v || null),
  bio: z
    .string()
    .trim()
    .max(160, "Keep it under 160 characters")
    .nullish()
    .transform((v) => v || null),
  cardTheme: z.enum(CARD_THEMES),
})
export type CardInput = z.infer<typeof cardSchema>
export type CardFormInput = z.input<typeof cardSchema>

export function suggestHandle(fullName: string) {
  return (
    fullName
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "player"
  )
}
