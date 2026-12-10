import type { Route } from "next"
import Link from "next/link"

import { ResultMark } from "@/components/player/result-mark"
import { formatDate } from "@/lib/format"
import type { MatchHistoryRow } from "@/server/queries/player-history"

const HOW = { walkover: "Walkover", forfeit: "Forfeit", dq: "DQ", played: null } as const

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

/**
 * Matches from one player's side: result, opponent, score, where and when.
 * Head-to-head lists leave out the opponent (it's always the same player)
 * and lead with the tournament instead.
 */
export function MatchList({
  rows,
  timezone,
  showOpponent = true,
}: {
  rows: MatchHistoryRow[]
  timezone: string
  showOpponent?: boolean
}) {
  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
      {rows.map((m) => {
        const tournament = (
          <Link href={`/tournaments/${m.tournamentSlug}` as Route} className="underline-offset-4 hover:underline">
            {m.tournamentName}
          </Link>
        )
        return (
          <li key={m.matchId} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/40">
            <ResultMark won={m.won} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">
                {showOpponent ? (
                  <>
                    vs <Opponent match={m} />
                  </>
                ) : (
                  <span className="font-medium">{tournament}</span>
                )}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {showOpponent ? tournament : m.format} · {formatDate(m.completedAt, timezone)}
              </p>
            </div>
            <span
              className={
                HOW[m.resultType]
                  ? "shrink-0 text-sm text-muted-foreground"
                  : "shrink-0 scoreboard text-xl text-foreground/90"
              }
            >
              {HOW[m.resultType] ?? m.score ?? ""}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
