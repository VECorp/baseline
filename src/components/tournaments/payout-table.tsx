import { LuMedal, LuTrophy } from "react-icons/lu"

import { placeAmounts, playerPrizes, type PrizeRule } from "@/engine"
import { formatMoney, formatPercent, ordinal } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Trophy and medal colors for 1st, 2nd and 3rd. */
export const PODIUM = ["text-amber-500", "text-zinc-400", "text-orange-700 dark:text-orange-400"]

/** A faint wash of the podium color behind 1st, 2nd and 3rd. */
const PODIUM_WASH = ["from-amber-400/12", "from-zinc-400/10", "from-orange-600/10"]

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
      <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card">
        {places.map((p, index) => (
          <li
            key={p.place}
            className={cn(
              "flex items-center gap-3 px-4 py-3",
              index < 3 && "bg-gradient-to-r to-transparent",
              PODIUM_WASH[index]
            )}
          >
            {index === 0 ? (
              <LuTrophy className={cn("size-5 shrink-0", PODIUM[0])} aria-hidden />
            ) : index < 3 ? (
              <LuMedal className={cn("size-5 shrink-0", PODIUM[index])} aria-hidden />
            ) : (
              <span className="size-5 shrink-0" />
            )}
            <span className="font-medium">{ordinal(p.place)} place</span>
            <span className="ml-auto text-right tabular-nums">
              {kind === "fixed" ? (
                <span className="scoreboard text-2xl">{formatMoney(p.amountCents ?? 0)}</span>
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
