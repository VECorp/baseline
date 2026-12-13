import type { Route } from "next"
import Link from "next/link"

import { ResultMark } from "@/components/player/result-mark"
import { formatDate } from "@/lib/format"
import type { MatchHistoryRow } from "@/server/queries/player-history"

const HOW = { walkover: "W/O", forfeit: "Forfeit", dq: "DQ", played: null } as const

function Opponent({ match }: { match: MatchHistoryRow }) {
  return match.opponent ? (
    <Link
      href={`/players/${match.opponent.handle}` as Route}
      className="font-medium underline-offset-4 hover:underline"
    >
      {match.opponentName}
    </Link>
  ) : (
    <span className="font-medium">{match.opponentName}</span>
  )
}

/** A player's matches as a results table, newest first: result, opponent, tournament, date and score. */
export function MatchList({ rows, timezone }: { rows: MatchHistoryRow[]; timezone: string }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <table className="w-full text-sm">
        <caption className="sr-only">Matches</caption>
        <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-12 py-2.5 pl-4 font-medium">
              <span className="sr-only">Result</span>
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Opponent
            </th>
            <th scope="col" className="hidden px-3 py-2.5 font-medium md:table-cell">
              Tournament
            </th>
            <th scope="col" className="hidden px-3 py-2.5 font-medium sm:table-cell">
              Date
            </th>
            <th scope="col" className="py-2.5 pr-4 pl-3 text-right font-medium">
              Score
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((m) => (
            <tr key={m.matchId}>
              <td className="py-3 pl-4">
                <ResultMark won={m.won} />
              </td>
              <td className="max-w-0 px-3 py-3">
                <span className="block truncate">
                  <Opponent match={m} />
                </span>
                <span className="block truncate text-xs text-muted-foreground md:hidden">
                  {m.tournamentName} · {formatDate(m.completedAt, timezone)}
                </span>
              </td>
              <td className="hidden max-w-0 px-3 py-3 md:table-cell">
                <Link
                  href={`/tournaments/${m.tournamentSlug}` as Route}
                  className="block truncate text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  {m.tournamentName}
                </Link>
              </td>
              <td className="hidden px-3 py-3 whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                {formatDate(m.completedAt, timezone)}
              </td>
              <td className="py-3 pr-4 pl-3 text-right font-semibold whitespace-nowrap tabular-nums">
                {HOW[m.resultType] ?? m.score ?? ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
