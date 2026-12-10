import type { TournamentRules } from "@/lib/db/schema"

/** "5v5 · Summoner's Rift", or just "5v5" when the format has no game modes. */
export function formatLabel(rules: Pick<TournamentRules, "formatName"> & { modeName?: string | null }) {
  return rules.modeName ? `${rules.formatName} · ${rules.modeName}` : rules.formatName
}
