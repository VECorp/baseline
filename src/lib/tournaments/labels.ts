import type { TournamentRules } from "@/lib/db/schema"

/** "Doubles · Clay", or just "Doubles" when the format has no court surfaces. */
export function formatLabel(rules: Pick<TournamentRules, "formatName"> & { modeName?: string | null }) {
  return rules.modeName ? `${rules.formatName} · ${rules.modeName}` : rules.formatName
}
