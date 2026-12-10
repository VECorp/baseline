import type { Route } from "next"
import Link from "next/link"
import { LuTrophy } from "react-icons/lu"

import { formatDate, formatMoney, formatPlacement } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { TournamentHistoryRow } from "@/server/queries/player-history"

/** Gold, silver and bronze chips for podium finishes. */
const FINISH_CHIP = [
  "bg-amber-400/15 text-amber-700 ring-amber-500/30 dark:text-amber-300",
  "bg-zinc-400/15 text-zinc-700 ring-zinc-400/30 dark:text-zinc-200",
  "bg-orange-600/15 text-orange-800 ring-orange-600/30 dark:text-orange-300",
]

export function TournamentHistory({ rows, timezone }: { rows: TournamentHistoryRow[]; timezone: string }) {
  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
      {rows.map((t) => {
        const champion = t.final && t.finish?.placeFrom === 1 && t.finish.placeTo === 1
        const podium = t.final && t.finish && t.finish.placeFrom <= 3 ? t.finish.placeFrom - 1 : null
        return (
          <li
            key={t.tournamentId}
            className={cn(
              "flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40",
              champion && "bg-gradient-to-r from-amber-400/10 to-transparent"
            )}
          >
            <div className="min-w-0 flex-1">
              <Link
                href={`/tournaments/${t.slug}` as Route}
                className="block truncate text-sm font-medium underline-offset-4 hover:underline"
              >
                {t.name}
              </Link>
              <p className="truncate text-xs text-muted-foreground">
                {formatDate(t.startsAt, timezone)} · {t.format}
              </p>
            </div>
            <span
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums",
                podium !== null && `ring-1 ${FINISH_CHIP[podium]}`
              )}
            >
              {champion ? <LuTrophy className="size-3.5" aria-label="Champion" /> : null}
              {t.finish ? formatPlacement(t.finish.placeFrom, t.finish.placeTo) : t.final ? "" : "Playing"}
            </span>
            <span className="w-14 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
              {t.winningsCents ? formatMoney(t.winningsCents) : ""}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
