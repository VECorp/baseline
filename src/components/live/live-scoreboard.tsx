import Link from "next/link"
import type { Route } from "next"
import { LuCheck } from "react-icons/lu"

import { PlayerAvatar } from "@/components/player/player-avatar"
import type { Scoreboard } from "@/lib/live/scoreboard"
import type { LiveMatchView, LiveSideView } from "@/lib/live/view"
import { cn } from "@/lib/utils"
import { TennisBall } from "./tennis-ball"

/** The red "Live" tag (a status colour). */
export function LiveTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[0.7rem] font-semibold tracking-wide text-red-600 uppercase dark:text-red-500",
        className
      )}
    >
      <span className="relative flex size-1.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-60 motion-reduce:hidden" />
        <span className="relative inline-flex size-1.5 rounded-full bg-red-600 dark:bg-red-500" />
      </span>
      Live
    </span>
  )
}

function SideName({ side, won, size }: { side: LiveSideView | null; won: boolean; size: "md" | "lg" }) {
  if (!side) return <span className="truncate text-muted-foreground italic">TBD</span>
  const m = side.members
  return (
    <span className="flex min-w-0 items-center gap-2">
      {m.length <= 1 ? (
        <PlayerAvatar
          name={m[0]?.fullName ?? side.name}
          photoUrl={m[0]?.photoUrl ?? null}
          className={size === "lg" ? "size-8" : "size-6"}
        />
      ) : (
        <span className="flex shrink-0 -space-x-2">
          {m.slice(0, 2).map((p) => (
            <PlayerAvatar key={p.userId} name={p.fullName} photoUrl={p.photoUrl} className="size-6 ring-2 ring-card" />
          ))}
        </span>
      )}
      <span className={cn("min-w-0 truncate", won && "font-semibold")}>{side.name}</span>
      {side.seed ? <span className="shrink-0 text-xs text-muted-foreground tabular-nums">[{side.seed}]</span> : null}
    </span>
  )
}

/**
 * ATP-style score rows: the server's ball, each player, games per set (the
 * current set in bold), and the points in the game being played.
 */
export function ScoreRows({
  sides,
  scoreboard,
  size = "md",
}: {
  sides: LiveMatchView["sides"]
  scoreboard: Scoreboard | null
  size?: "md" | "lg"
}) {
  const sets = scoreboard?.sets ?? []
  const cell = size === "lg" ? "w-7 text-lg" : "w-5 text-sm"
  return (
    <div role="table" aria-label="Score" className="flex flex-col">
      {([0, 1] as const).map((i) => {
        const won = scoreboard?.winner === i
        const lost = scoreboard?.winner !== null && scoreboard?.winner !== undefined && !won
        const serving = scoreboard?.server === i
        return (
          <div
            key={i}
            role="row"
            className={cn(
              "flex items-center gap-2",
              size === "lg" ? "h-12 text-base" : "h-9 text-sm",
              i === 0 && "border-b",
              lost && "text-muted-foreground"
            )}
          >
            <span role="cell" className="flex w-3 shrink-0 justify-center">
              {serving ? <TennisBall label="Serving" className={size === "lg" ? "size-3" : undefined} /> : null}
            </span>
            <span role="rowheader" className="flex min-w-0 flex-1 items-center gap-1.5">
              <SideName side={sides[i]} won={won} size={size} />
              {won ? (
                <LuCheck className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-500" aria-label="Winner" />
              ) : null}
            </span>
            {sets.map((set, s) => {
              const mine = set.games[i]
              const theirs = set.games[i === 0 ? 1 : 0]
              const tookSet = !set.current && mine > theirs
              return (
                <span
                  role="cell"
                  key={s}
                  className={cn(
                    "relative shrink-0 text-center tabular-nums",
                    cell,
                    set.current ? "font-semibold text-foreground" : tookSet ? "font-semibold" : "text-muted-foreground"
                  )}
                >
                  {mine}
                  {set.tiebreakLoser !== null && !tookSet ? (
                    <sup className="absolute top-0.5 -right-0.5 text-[0.6rem] font-normal">{set.tiebreakLoser}</sup>
                  ) : null}
                </span>
              )
            })}
            {scoreboard?.points ? (
              <span
                role="cell"
                className={cn(
                  "ml-1 flex shrink-0 items-center justify-center rounded bg-primary font-semibold text-primary-foreground tabular-nums",
                  size === "lg" ? "h-9 w-12 text-lg" : "h-6 w-9 text-sm"
                )}
              >
                {scoreboard.points[i] || " "}
              </span>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

/** One match's live score, as a card (tournament pages, home page). */
export function LiveMatchCard({ match, showTournament = false }: { match: LiveMatchView; showTournament?: boolean }) {
  const sb = match.scoreboard
  const meta = [showTournament ? match.tournament.name : null, match.label, match.court].filter(Boolean).join(" · ")
  return (
    <article className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3 shadow-xs">
      <header className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          {showTournament ? (
            <Link
              href={`/tournaments/${match.tournament.slug}/bracket` as Route}
              className="hover:text-foreground hover:underline"
            >
              {meta}
            </Link>
          ) : (
            meta
          )}
        </span>
        {match.finished ? (
          <span className="shrink-0 font-medium">Final</span>
        ) : sb?.situation ? (
          <span className="shrink-0 font-medium text-foreground">{sb.situation}</span>
        ) : (
          <LiveTag className="shrink-0" />
        )}
      </header>
      <ScoreRows sides={match.sides} scoreboard={sb} />
      {sb?.situation && !match.finished ? (
        <footer className="flex items-center justify-between text-xs text-muted-foreground">
          <LiveTag />
          {match.umpire ? <span>Umpire: {match.umpire}</span> : null}
        </footer>
      ) : match.umpire ? (
        <footer className="text-xs text-muted-foreground">Umpire: {match.umpire}</footer>
      ) : null}
    </article>
  )
}
