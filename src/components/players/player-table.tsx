import type { Route } from "next"
import Link from "next/link"

import { PlayerAvatar } from "@/components/player/player-avatar"
import { formatMoney, formatWinRate } from "@/lib/format"
import { winRate, type PlayerCardData } from "@/lib/players/card"
import { cn } from "@/lib/utils"

const num = "px-3 py-3 text-right tabular-nums"

/** Players as a table, like a pro tour's player list: who they are, how they play, and their numbers. */
export function PlayerTable({ players, className }: { players: PlayerCardData[]; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-lg border bg-card", className)}>
      <table className="w-full text-sm">
        <caption className="sr-only">Players</caption>
        <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-full px-4 py-2.5 text-left font-medium sm:w-[40%]">
              Player
            </th>
            <th scope="col" className="hidden px-3 py-2.5 text-left font-medium md:table-cell">
              NTRP
            </th>
            <th scope="col" className="hidden px-3 py-2.5 text-left font-medium lg:table-cell">
              Plays
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">
              W-L
            </th>
            <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
              Win %
            </th>
            <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
              Titles
            </th>
            <th scope="col" className="hidden px-4 py-2.5 text-right font-medium md:table-cell">
              Prize money
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {players.map((p) => {
            const sub = [p.nickname ? `“${p.nickname}”` : null, p.hometown].filter(Boolean).join(" · ")
            return (
              <tr key={p.handle} className="transition-colors hover:bg-muted/40">
                <td className="max-w-0 px-4 py-3">
                  <span className="flex min-w-0 items-center gap-3">
                    <PlayerAvatar name={p.fullName} photoUrl={p.photoUrl} className="size-10" />
                    <span className="min-w-0">
                      <Link
                        href={`/players/${p.handle}` as Route}
                        className="block truncate font-semibold underline-offset-4 hover:underline"
                      >
                        {p.fullName}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">
                        {/* On phones the rating rides along here. */}
                        <span className="md:hidden">{p.game ? `NTRP ${p.game.rank}${sub ? " · " : ""}` : ""}</span>
                        {sub}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="hidden px-3 py-3 tabular-nums md:table-cell">{p.game?.rank ?? "-"}</td>
                <td className="hidden px-3 py-3 whitespace-nowrap text-muted-foreground lg:table-cell">
                  {p.game?.role ?? "-"}
                </td>
                <td className={cn(num, "font-semibold whitespace-nowrap")}>
                  {p.stats.wins}-{p.stats.losses}
                </td>
                <td className={cn(num, "hidden sm:table-cell")}>{formatWinRate(winRate(p.stats))}</td>
                <td className={cn(num, "hidden sm:table-cell")}>{p.stats.titles}</td>
                <td className={cn(num, "hidden pr-4 md:table-cell")}>{formatMoney(p.stats.winningsCents)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
