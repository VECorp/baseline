import type { RiotChampion } from "@/lib/db/schema"

import { formatRiotRank } from "./ranks"

/** What Baseline shows from Riot's API about a player (src/server/services/riot.ts keeps it fresh). */
export type RiotSummary = {
  /** Their League server, e.g. "na1". */
  platform: string | null
  /** Solo/Duo this season; null when they're unranked in it. */
  solo: { tier: string; division: string | null; lp: number; wins: number; losses: number } | null
  /** Most-played champions by mastery, most first. */
  champions: RiotChampion[]
  /** Champion icons come from this Data Dragon version. */
  ddragonVersion: string | null
}

/** A champion's square icon from Data Dragon. */
export const championIconUrl = (version: string, key: string) =>
  `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${key}.png`

/** Who sets a player's rank, for the rank picker: an admin's correction, then Riot's Solo/Duo rank, then them. */
export function rankSourceFor(game: { skillSetByAdmin: boolean; riot: RiotSummary | null } | null) {
  const solo = game?.riot?.solo
  if (game?.skillSetByAdmin) return { rankSource: "admin" as const, riotRank: null }
  if (solo) return { rankSource: "riot" as const, riotRank: formatRiotRank(solo.tier, solo.division) }
  return { rankSource: "player" as const, riotRank: null }
}
