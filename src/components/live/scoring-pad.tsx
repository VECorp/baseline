"use client"

import type { Route } from "next"
import Link from "next/link"
import { useRef, useState, useTransition } from "react"
import { LuChevronLeft, LuUndo2 } from "react-icons/lu"
import { toast } from "sonner"

import { ButtonLink } from "@/components/button-link"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { Side } from "@/engine/tennis-score"
import { buildScoreboard } from "@/lib/live/scoreboard"
import type { LiveMatchView } from "@/lib/live/view"
import { cn } from "@/lib/utils"
import { reloadScore, scorePoint, startScoring, undoPoint } from "@/server/actions/live-scores"
import { LiveTag, ScoreRows } from "./live-scoreboard"
import { TennisBall } from "./tennis-ball"

const SIDES = ["a", "b"] as const

/**
 * The umpire's screen: two big buttons for who won the point, and undo.
 * Taps show at once and are sent in order; if another phone scored in the
 * meantime, the screen reloads the real score.
 */
export function ScoringPad({ initial, role }: { initial: LiveMatchView; role: "staff" | "umpire" | "player" }) {
  const [match, setMatch] = useState(initial)
  // The points as this screen shows them (ahead of the server while taps are on their way).
  const [points, setPoints] = useState<Side[]>(initial.score?.points ?? [])
  const [sending, setSending] = useState(0)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const failed = useRef(false)

  const score = match.score
  const board = score ? buildScoreboard(score.format, score.firstServer, points) : null
  const over = board?.winner != null
  const names = match.sides.map((s) => s?.name ?? "TBD") as [string, string]

  async function resync() {
    const fresh = await reloadScore({ matchId: match.id })
    if (fresh.ok) {
      setMatch(fresh.data)
      setPoints(fresh.data.score?.points ?? [])
    }
  }

  /** Sends one change after the ones before it; `n` is how many points the server should have first. */
  function send(run: () => ReturnType<typeof scorePoint>) {
    setSending((c) => c + 1)
    queue.current = queue.current.then(async () => {
      try {
        if (failed.current) return
        const result = await run()
        if (!result.ok) {
          failed.current = true
          toast.error(result.error)
          await resync()
          return
        }
        setMatch(result.data)
      } catch {
        failed.current = true
        toast.error("Couldn't reach the server. Check your connection; the score has been reloaded.")
        await resync().catch(() => {})
      } finally {
        setSending((c) => {
          if (c === 1) failed.current = false
          return c - 1
        })
      }
    })
  }

  function point(side: Side) {
    if (!board || over) return
    const n = points.length
    setPoints([...points, side])
    navigator.vibrate?.(12)
    send(() => scorePoint({ matchId: match.id, point: side, pointsPlayed: n }))
  }

  function undo() {
    if (!points.length) return
    const n = points.length
    setPoints(points.slice(0, -1))
    send(() => undoPoint({ matchId: match.id, pointsPlayed: n }))
  }

  const header = (
    <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
      <Link
        href={"/score" as Route}
        className="-ml-2 flex h-11 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <LuChevronLeft className="size-4" aria-hidden /> Matches
      </Link>
      <div className="min-w-0 text-right text-xs text-muted-foreground">
        <p className="truncate font-medium text-foreground">{match.tournament.name}</p>
        <p className="truncate">{[match.label, match.court].filter(Boolean).join(" · ")}</p>
      </div>
    </header>
  )

  if (!score) return <StartScoring match={match} header={header} onStarted={(m) => (setMatch(m), setPoints([]))} />

  return (
    <div className="flex min-h-svh flex-col">
      {header}
      <section className="flex flex-col gap-2 px-4 pt-4 pb-3">
        <div className="flex h-5 items-center justify-between text-xs">
          {over ? <span className="font-medium text-muted-foreground">Final</span> : <LiveTag />}
          <span className="flex items-center gap-2 text-muted-foreground">
            {sending ? <Spinner className="size-3" /> : null}
            {sending ? "Saving" : "Saved"}
          </span>
        </div>
        <ScoreRows sides={match.sides} scoreboard={board} size="lg" />
        <p className="h-6 text-center text-sm font-semibold" aria-live="polite">
          {board?.situation ?? ""}
        </p>
      </section>

      {over ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-10 text-center">
          <p className="text-lg font-semibold text-balance">
            {names[board!.winner!]} won {board!.winner === 0 ? board!.text : flipText(board!.text)}
          </p>
          <p className="text-sm text-muted-foreground">
            {sending ? "Recording the result..." : "The result is in the bracket and the winner moves on."}
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" size="lg" onClick={undo} disabled={Boolean(sending) || match.finished}>
              <LuUndo2 aria-hidden /> Undo last point
            </Button>
            <ButtonLink size="lg" href={`/tournaments/${match.tournament.slug}/bracket` as Route}>
              See the bracket
            </ButtonLink>
          </div>
        </section>
      ) : (
        <section className="flex flex-1 flex-col gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {SIDES.map((side, i) => (
            <button
              key={side}
              type="button"
              onClick={() => point(side)}
              className={cn(
                "flex min-h-28 flex-1 flex-col items-center justify-center gap-1 rounded-xl border bg-card px-4 shadow-xs transition-transform duration-150 ease-out select-none",
                "touch-manipulation outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.98]"
              )}
            >
              <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Point</span>
              <span className="flex max-w-full items-center gap-2 text-xl font-semibold">
                {board?.server === i ? <TennisBall label="Serving" className="size-3.5" /> : null}
                <span className="truncate">{names[i]}</span>
              </span>
            </button>
          ))}
          <div className="flex items-center justify-between gap-3 pt-1">
            <Button variant="outline" size="lg" className="h-11" onClick={undo} disabled={!points.length}>
              <LuUndo2 aria-hidden /> Undo
            </Button>
            <p className="text-right text-xs text-muted-foreground">
              {match.formatLabel}
              <br />
              {role === "umpire"
                ? "You're the umpire"
                : role === "player"
                  ? "Scored by the players"
                  : "Scoring as organizer"}
            </p>
          </div>
        </section>
      )}
    </div>
  )
}

/** "6-4 3-6 [10-7]" from the other side's point of view. */
function flipText(text: string) {
  return text.replace(/(\d+)-(\d+)/g, "$2-$1")
}

function StartScoring({
  match,
  header,
  onStarted,
}: {
  match: LiveMatchView
  header: React.ReactNode
  onStarted: (m: LiveMatchView) => void
}) {
  const [server, setServer] = useState<Side | null>(null)
  const [pending, start] = useTransition()
  const ready = match.status === "ready" && match.sides[0] && match.sides[1]

  return (
    <div className="flex min-h-svh flex-col">
      {header}
      <section className="flex flex-1 flex-col gap-5 px-4 py-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold text-balance">
            {match.sides[0]?.name ?? "TBD"} vs {match.sides[1]?.name ?? "TBD"}
          </h1>
          <p className="text-sm text-muted-foreground">{match.formatLabel}</p>
        </div>
        {!ready ? (
          <p className="rounded-lg border px-4 py-3 text-sm text-muted-foreground">
            {match.status === "completed"
              ? "This match is over."
              : "This match can be scored once both players are known."}
          </p>
        ) : (
          <>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3 text-sm font-medium">Who serves first?</legend>
              {SIDES.map((side, i) => (
                <label
                  key={side}
                  className={cn(
                    "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-card px-4 text-base font-medium transition-colors",
                    "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                    server === side && "border-primary bg-primary/[0.06]"
                  )}
                >
                  <input
                    type="radio"
                    name="first-server"
                    value={side}
                    checked={server === side}
                    onChange={() => setServer(side)}
                    className="sr-only"
                  />
                  <span className="flex w-4 justify-center">
                    {server === side ? <TennisBall className="size-3.5" /> : null}
                  </span>
                  <span className="truncate">{match.sides[i]?.name}</span>
                </label>
              ))}
            </fieldset>
            <Button
              size="lg"
              className="mt-auto h-12 w-full"
              disabled={!server || pending}
              onClick={() =>
                start(async () => {
                  const result = await startScoring({ matchId: match.id, firstServer: server! })
                  if (!result.ok) return void toast.error(result.error)
                  onStarted(result.data)
                })
              }
            >
              {pending ? <Spinner /> : null} Start scoring
            </Button>
          </>
        )}
      </section>
    </div>
  )
}
