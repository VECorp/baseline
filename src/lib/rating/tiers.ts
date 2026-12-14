// Tour levels: bands of the Baseline Rating (1.00-16.00). A tournament set to
// a level is for players rated in it or below; Open is for everyone.

export const TIER_KEYS = ["futures", "challenger", "tour", "masters"] as const
export type TierKey = (typeof TIER_KEYS)[number]

export type Tier = {
  key: TierKey
  name: string
  /** Lowest rating in the band. */
  min: number
  /** The band ends below this (null: no ceiling). */
  below: number | null
  description: string
}

export const TIERS: readonly Tier[] = [
  { key: "futures", name: "Futures", min: 1, below: 5, description: "New to match play, or getting back into it." },
  { key: "challenger", name: "Challenger", min: 5, below: 8, description: "Steady rallies and a reliable serve." },
  { key: "tour", name: "Tour", min: 8, below: 11, description: "Strong club players with real weapons." },
  { key: "masters", name: "Masters", min: 11, below: null, description: "The top of the league." },
]

export function tierByKey(key: TierKey): Tier {
  return TIERS.find((t) => t.key === key)!
}

/** The level a rating falls in. */
export function tierFor(rating: number): Tier {
  return TIERS.find((t) => t.below === null || rating < t.below)!
}

/** Whether a player rated `rating` may enter an event set to `tier` (that level or below; Open is null). */
export function canEnterTier(rating: number, tier: TierKey | null): boolean {
  if (!tier) return true
  const { below } = tierByKey(tier)
  return below === null || rating < below
}

/** "Challenger · under 8.00" */
export function tierRange(tier: Tier): string {
  return tier.below === null ? `${formatRating(tier.min)} and up` : `under ${formatRating(tier.below)}`
}

/** Ratings always show two decimals: 7.42. */
export function formatRating(rating: number): string {
  return rating.toFixed(2)
}
