// Riot's ranked tiers, and how they map onto Baseline's ranks (Iron to Master+).

/** Riot's tiers, lowest first. */
export const RIOT_TIERS = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
  "MASTER",
  "GRANDMASTER",
  "CHALLENGER",
] as const
export type RiotTier = (typeof RIOT_TIERS)[number]

/** The top three tiers have no divisions. */
const APEX = new Set<string>(["MASTER", "GRANDMASTER", "CHALLENGER"])

const titleCase = (word: string) => word.charAt(0) + word.slice(1).toLowerCase()

/** "Emerald III", or "Grandmaster" for a tier without divisions. */
export function formatRiotRank(tier: string, division: string | null) {
  const name = titleCase(tier)
  return APEX.has(tier) || !division ? name : `${name} ${division}`
}

/**
 * The Baseline rank a Riot tier counts as: the one with the same name, and Master+ for
 * Master, Grandmaster and Challenger. Null when admins renamed it out of reach.
 */
export function rankForTier<T extends { label: string }>(tier: string, ranks: readonly T[]): T | null {
  const wanted = APEX.has(tier) ? ["master+", "master"] : [tier.toLowerCase()]
  for (const name of wanted) {
    const match = ranks.find((r) => r.label.trim().toLowerCase() === name)
    if (match) return match
  }
  return null
}
