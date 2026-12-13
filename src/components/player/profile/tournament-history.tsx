import type { Route } from "next"
import Link from "next/link"
import { LuTrophy } from "react-icons/lu"

import { formatDate, formatMoney, formatPlacement } from "@/lib/format"
import type { TournamentHistoryRow } from "@/server/queries/player-history"

/** A player's tournaments as an activity table: date, tournament, format, finish and prize money. */
export function TournamentHistory({ rows, timezone }: { rows: TournamentHistoryRow[]; timezone: string }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <table className="w-full text-sm">
        <caption className="sr-only">Tournaments</caption>
        <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="hidden py-2.5 pl-4 font-medium sm:table-cell">
              Date
            </th>
            <th scope="col" className="px-4 py-2.5 font-medium sm:px-3">
              Tournament
            </th>
            <th scope="col" className="hidden px-3 py-2.5 font-medium md:table-cell">
              Format
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">
              Finish
            </th>
            <th scope="col" className="py-2.5 pr-4 pl-3 text-right font-medium">
              Prize
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((t) => {
            const champion = t.final && t.finish?.placeFrom === 1 && t.finish.placeTo === 1
            return (
              <tr key={t.tournamentId}>
                <td className="hidden py-3 pl-4 whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                  {formatDate(t.startsAt, timezone)}
                </td>
                <td className="max-w-0 px-4 py-3 sm:px-3">
                  <Link
                    href={`/tournaments/${t.slug}` as Route}
                    className="block truncate font-medium underline-offset-4 hover:underline"
                  >
                    {t.name}
                  </Link>
                  <span className="block truncate text-xs text-muted-foreground md:hidden">
                    <span className="sm:hidden">{formatDate(t.startsAt, timezone)} · </span>
                    {t.format}
                  </span>
                </td>
                <td className="hidden px-3 py-3 whitespace-nowrap text-muted-foreground md:table-cell">{t.format}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                    {champion ? <LuTrophy className="size-3.5 text-brand-ink" aria-label="Champion" /> : null}
                    {t.finish ? formatPlacement(t.finish.placeFrom, t.finish.placeTo) : t.final ? "-" : "Playing"}
                  </span>
                </td>
                <td className="py-3 pr-4 pl-3 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                  {t.winningsCents ? formatMoney(t.winningsCents) : "-"}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
