import { placeAmounts, playerPrizes, type PrizeRule } from "@/engine"
import { formatMoney, formatPercent, ordinal } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * Prize per place. For percent structures, pass `poolCents` (collected so far,
 * or the full-field pool) to show estimated dollar amounts, and `rule` to show
 * them as they're paid: per player, rounded up and capped.
 */
export function PayoutTable({
  kind,
  places,
  poolCents,
  poolLabel,
  rule,
  teamSize = 1,
  className,
}: {
  kind: "fixed" | "percent"
  places: { place: number; amountCents: number | null; basisPoints: number | null }[]
  poolCents?: number
  poolLabel?: string
  rule?: PrizeRule
  teamSize?: number
  className?: string
}) {
  if (!places.length)
    return (
      <p className={cn("text-sm text-muted-foreground", className)}>
        No cash prizes for this one. Bragging rights only.
      </p>
    )
  const estimates =
    kind === "percent" && poolCents !== undefined ? percentEstimates(places, poolCents, rule, teamSize) : null

  return (
    <div className={className}>
      <ul className="flex flex-col divide-y overflow-hidden rounded-lg border bg-card">
        {places.map((p, index) => (
          <li key={p.place} className="flex items-center gap-3 px-4 py-3 text-sm">
            <span className="font-medium">{ordinal(p.place)} place</span>
            <span className="ml-auto text-right tabular-nums">
              {kind === "fixed" ? (
                <span className="font-semibold">{formatMoney(p.amountCents ?? 0)}</span>
              ) : (
                <>
                  <span className="font-semibold">{formatPercent(p.basisPoints ?? 0)}</span>
                  {estimates ? (
                    <span className="ml-2 text-sm text-muted-foreground">
                      ≈ {formatMoney(estimates[index]?.entryCents ?? 0)}
                      {estimates[index]?.eachCents !== undefined
                        ? ` (${formatMoney(estimates[index].eachCents)} each)`
                        : ""}
                    </span>
                  ) : null}
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      {kind === "percent" && poolLabel ? <p className="mt-2 text-xs text-muted-foreground">{poolLabel}</p> : null}
    </div>
  )
}

/** What each place pays from `poolCents`: the entry's total, and each player's share for teams. */
function percentEstimates(
  places: { basisPoints: number | null }[],
  poolCents: number,
  rule: PrizeRule | undefined,
  teamSize: number
): { entryCents: number; eachCents?: number }[] {
  const amounts = placeAmounts({ kind: "percent", basisPoints: places.map((p) => p.basisPoints ?? 0) }, poolCents)
  if (!rule) return amounts.map((entryCents) => ({ entryCents }))
  const lines = amounts.map((cents, i) => ({ entryId: String(i), placeFrom: i + 1, placeTo: i + 1, cents }))
  return playerPrizes(lines, () => teamSize, rule, poolCents).map((line) => ({
    entryCents: line.cents,
    eachCents: teamSize > 1 ? line.perPlayerCents : undefined,
  }))
}
