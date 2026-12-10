// Baseline's rule for prizes that come from entry fees, shared by the form,
// the live prize total and the payouts themselves.
import { placeAmounts, playerPrizes, winnerPrize, type PayoutStructure, type PrizeRule } from "@/engine"

/** Shares of entry fees round up to the next dollar; a tournament can cap each winner at a multiple of the fee. */
export function prizeRuleFor(t: { prizeCapMultiple: number | null; entryFeeCents: number }): PrizeRule {
  return {
    capPerPlayerCents: t.prizeCapMultiple === null ? null : t.prizeCapMultiple * t.entryFeeCents,
    roundUpTo: 100,
  }
}

export type PrizeOutlook = {
  /** What 1st place takes right now: the whole entry (team) and each player. */
  now: { entryCents: number; perPlayerCents: number }
  /** The most 1st place can take: with a full field, or at the cap. */
  max: { entryCents: number; perPlayerCents: number }
  /** The cap is what limits the max (more players won't raise it). */
  capped: boolean
}

/**
 * The winner's prize from a percent pool as it stands (`poolCents`) and at its
 * most (`fullPoolCents`, a full field). Null for fixed prizes, which don't move.
 */
export function prizeOutlook(
  t: { payoutKind: "fixed" | "percent"; prizeCapMultiple: number | null; entryFeeCents: number; teamSize: number },
  basisPoints: number[],
  poolCents: number,
  fullPoolCents: number
): PrizeOutlook | null {
  if (t.payoutKind !== "percent" || !basisPoints.length || t.entryFeeCents === 0) return null
  const structure: PayoutStructure = { kind: "percent", basisPoints }
  const rule = prizeRuleFor(t)
  const now = winnerPrize(structure, poolCents, t.teamSize, rule)
  const max = winnerPrize(structure, Math.max(fullPoolCents, poolCents), t.teamSize, rule)
  return { now, max, capped: rule.capPerPlayerCents !== null && max.perPlayerCents === rule.capPerPlayerCents }
}

export type PrizeSnapshot = {
  /** Entry fees from confirmed players so far. */
  poolCents: number
  /** The winner's prize now and at most; null for fixed prizes. */
  outlook: PrizeOutlook | null
}

/** Everything the live prize total shows, from a tournament's summary. */
export function prizeSnapshot(t: {
  payoutKind: "fixed" | "percent"
  prizeCapMultiple: number | null
  entryFeeCents: number
  maxEntries: number
  rules: { teamSize: number }
  payoutPlaces: { basisPoints: number | null }[]
  poolCents: number
}): PrizeSnapshot {
  const teamSize = t.rules.teamSize
  const fullPoolCents = t.entryFeeCents * t.maxEntries * teamSize
  const outlook = prizeOutlook(
    { ...t, teamSize },
    t.payoutPlaces.map((p) => p.basisPoints ?? 0),
    t.poolCents,
    fullPoolCents
  )
  return { poolCents: t.poolCents, outlook }
}

/**
 * What a tournament would pay out in prizes from `poolCents` of entry fees (every place
 * filled, by one entry of `teamSize` players each): fixed prizes as set, percent prizes
 * rounded up per player and capped. Used to show a host's cut before the results are in.
 */
export function projectedPrizesCents(
  t: { payoutKind: "fixed" | "percent"; prizeCapMultiple: number | null; entryFeeCents: number; teamSize: number },
  places: { amountCents: number | null; basisPoints: number | null }[],
  poolCents: number
) {
  const structure: PayoutStructure =
    t.payoutKind === "fixed"
      ? { kind: "fixed", cents: places.map((p) => p.amountCents ?? 0) }
      : { kind: "percent", basisPoints: places.map((p) => p.basisPoints ?? 0) }
  const amounts = placeAmounts(structure, poolCents)
  if (structure.kind === "fixed") return amounts.reduce((sum, cents) => sum + cents, 0)
  const lines = amounts.map((cents, i) => ({ entryId: `place-${i + 1}`, placeFrom: i + 1, placeTo: i + 1, cents }))
  return playerPrizes(lines, () => t.teamSize, prizeRuleFor(t), poolCents).reduce((sum, line) => sum + line.cents, 0)
}
