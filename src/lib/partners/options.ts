import { z } from "zod"

/** When someone can play. */
export const SLOTS = {
  weekday_morning: "Weekday mornings",
  weekday_afternoon: "Weekday afternoons",
  weekday_evening: "Weekday evenings",
  weekend_morning: "Weekend mornings",
  weekend_afternoon: "Weekend afternoons",
  weekend_evening: "Weekend evenings",
} as const
export type Slot = keyof typeof SLOTS
export const SLOT_KEYS = Object.keys(SLOTS) as [Slot, ...Slot[]]

/** What someone wants to play. */
export const PLAY_TYPES = { singles: "Singles", doubles: "Doubles", hitting: "Just hitting" } as const
export type PlayType = keyof typeof PLAY_TYPES
export const PLAY_TYPE_KEYS = Object.keys(PLAY_TYPES) as [PlayType, ...PlayType[]]

/** How far someone will go to play, and the search's distance choices. */
export const DISTANCES = [5, 10, 25, 50] as const

/** The most "Ask to play" requests one person can have waiting at once. */
export const MAX_OPEN_REQUESTS = 10

export const listingInput = z.object({
  zip: z
    .string()
    .trim()
    .regex(/^\d{5}$/, "Enter a 5-digit ZIP code."),
  travelMiles: z.number().int().min(1).max(100),
  slots: z.array(z.enum(SLOT_KEYS)).min(1, "Pick at least one time.").max(SLOT_KEYS.length),
  playTypes: z.array(z.enum(PLAY_TYPE_KEYS)).min(1, "Pick at least one.").max(PLAY_TYPE_KEYS.length),
  note: z
    .string()
    .trim()
    .max(200)
    .transform((v) => v || null),
  active: z.boolean(),
})
export type ListingInput = z.input<typeof listingInput>
export type ListingValues = z.output<typeof listingInput>

export const requestInput = z.object({
  toUserId: z.string().min(1),
  when: z
    .string()
    .trim()
    .max(80)
    .transform((v) => v || null),
  message: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null),
})

/** Search filters, as they appear in the URL. */
export const searchFilters = z.object({
  zip: z
    .string()
    .regex(/^\d{5}$/)
    .optional()
    .catch(undefined),
  miles: z.coerce
    .number()
    .refine((n) => (DISTANCES as readonly number[]).includes(n))
    .catch(25),
  minAge: z.coerce.number().int().min(10).max(99).optional().catch(undefined),
  maxAge: z.coerce.number().int().min(10).max(99).optional().catch(undefined),
  /** NTRP levels, by label ("3.5"). */
  minLevel: z.string().max(8).optional().catch(undefined),
  maxLevel: z.string().max(8).optional().catch(undefined),
  play: z.enum(PLAY_TYPE_KEYS).optional().catch(undefined),
  slot: z.enum(SLOT_KEYS).optional().catch(undefined),
})
export type SearchFilters = z.infer<typeof searchFilters>
