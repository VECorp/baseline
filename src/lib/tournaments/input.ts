// Validation for creating/editing a tournament, shared by the tournament form and server.
import { z } from "zod"
import { DEFAULT_SCORING, SCORING_KEYS } from "@/engine/tennis-score"
import { TIER_KEYS } from "@/lib/rating/tiers"

import { LOCAL_DATETIME_RE } from "@/lib/time"

export const PAYOUT_KINDS = ["fixed", "percent"] as const
export type PayoutKind = (typeof PAYOUT_KINDS)[number]

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .nullish()
    .transform((v) => v || null)

/** Where a stream can be: a Twitch stream or Discord channel. */
const STREAM_HOSTS = ["discord.gg", "discord.com", "twitch.tv"]

/** The kind of stream a link points at, or null if it isn't an https Discord or Twitch link. */
export function streamKind(value: string): "discord" | "twitch" | null {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== "https:") return null
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "")
  if (!STREAM_HOSTS.includes(host)) return null
  return host.startsWith("discord") ? "discord" : "twitch"
}

const money = z.coerce
  .number({ error: "Enter an amount" })
  .min(0, "Can't be negative")
  .max(100_000, "That's a lot. Check the amount")
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, "Use dollars and cents, e.g. 25 or 12.50")

export const tournamentInputSchema = z
  .object({
    name: z.string().trim().min(3, "Give it a name").max(80),
    formatId: z.uuid({ error: "Pick a format" }),
    /** Required when the format has court surfaces; empty otherwise. */
    modeId: z
      .union([z.uuid({ error: "Pick a court surface" }), z.literal("")])
      .nullish()
      .transform((v) => v || null),
    description: z
      .string()
      .trim()
      .max(4000)
      .nullish()
      .transform((v) => v || null),
    startsAt: z.string().regex(LOCAL_DATETIME_RE, "Pick the date and start time"),
    registrationDeadline: z.string().regex(LOCAL_DATETIME_RE, "Pick the registration deadline"),
    /** Where to play, e.g. the courts and a check-in time. Only registered players see it. */
    venueDetails: z.string().trim().min(1, "Tell players where to play").max(1000, "At most 1000 characters"),
    /** Where everyone can watch it: a Discord channel or Twitch link. Shown to everyone. */
    streamUrl: z
      .string()
      .trim()
      .max(300, "At most 300 characters")
      .nullish()
      .transform((v) => v || null)
      .refine((v) => v === null || streamKind(v) !== null, "Use an https link to a Discord channel or Twitch"),
    maxEntries: z.coerce.number({ error: "How many can play?" }).int().min(2, "At least 2").max(256, "At most 256"),
    entryFee: money,
    payoutKind: z.enum(PAYOUT_KINDS),
    /** Percent prizes: each winner takes at most this many times the entry fee. Empty means no cap. */
    prizeCapMultiple: z
      .union([
        z.literal(""),
        z.coerce
          .number({ error: "Enter a whole number" })
          .int("Enter a whole number")
          .min(1, "At least 1x")
          .max(1000, "At most 1000x"),
      ])
      .nullish()
      .transform((v) => (v === "" || v === undefined ? null : v)),
    /** Dollars per place (fixed) or percent per place (percent), 1st place first. */
    payoutPlaces: z
      .array(z.object({ value: z.coerce.number({ error: "Enter a value" }).min(0, "Can't be negative") }))
      .max(16),
    /** Prizes beyond money, e.g. "Trophy + $50 gift card". */
    prizeNote: optionalText(120),
    thirdPlaceMatch: z.boolean(),
    drawMode: z.enum(["tiered", "strict"]),
    /** Tour level: players rated in it or below may enter. "open" is for everyone. */
    tier: z.enum(["open", ...TIER_KEYS]).default("open"),
    /** How matches are scored live (see src/engine/tennis-score.ts). */
    scoring: z.enum(SCORING_KEYS).default(DEFAULT_SCORING),
  })
  .superRefine((t, ctx) => {
    if (t.registrationDeadline > t.startsAt) {
      ctx.addIssue({ code: "custom", path: ["registrationDeadline"], message: "Must be before the tournament starts" })
    }
    if (t.payoutKind === "percent") {
      const total = t.payoutPlaces.reduce((sum, p) => sum + p.value, 0)
      if (total > 100)
        ctx.addIssue({ code: "custom", path: ["payoutPlaces"], message: `Adds up to ${total}%, more than 100%` })
      t.payoutPlaces.forEach((p, i) => {
        if (Math.round(p.value * 100) !== p.value * 100) {
          ctx.addIssue({ code: "custom", path: ["payoutPlaces", i, "value"], message: "Up to 2 decimals" })
        }
      })
    } else {
      t.payoutPlaces.forEach((p, i) => {
        if (Math.abs(Math.round(p.value * 100) - p.value * 100) > 1e-6) {
          ctx.addIssue({ code: "custom", path: ["payoutPlaces", i, "value"], message: "Dollars and cents only" })
        }
      })
    }
    if (t.payoutPlaces.length > t.maxEntries) {
      ctx.addIssue({ code: "custom", path: ["payoutPlaces"], message: "More paid places than entries" })
    }
  })

export type TournamentInput = z.infer<typeof tournamentInputSchema>
export type TournamentFormInput = z.input<typeof tournamentInputSchema>

/** Payout values from the form, as stored: cents (fixed) or basis points (percent). */
export function payoutValuesToStorage(kind: PayoutKind, places: { value: number }[]) {
  return places.map((p, index) => ({
    place: index + 1,
    amountCents: kind === "fixed" ? Math.round(p.value * 100) : null,
    basisPoints: kind === "percent" ? Math.round(p.value * 100) : null,
  }))
}
