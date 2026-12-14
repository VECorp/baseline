import type { Route } from "next"
import { LuClipboardPen, LuTrophy } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { MatchCard } from "@/components/bracket/match-card"
import { ResultMark } from "@/components/player/result-mark"
import { allMatches, scoreFor } from "@/lib/brackets/match-helpers"
import type { DivisionView } from "@/lib/brackets/view-model"
import { formatMoney, formatPlacement } from "@/lib/format"

/** The signed-in player's path through the bracket: what's next, results so far, and where they finished. */
export function MyMatches({
  divisions,
  entryIds,
  timezone,
}: {
  divisions: DivisionView[]
  entryIds: string[]
  timezone: string
}) {
  const mine = new Set(entryIds)
  const division = divisions.find((d) => Object.keys(d.entries).some((id) => mine.has(id)))
  if (!division) return null
  const entryId = Object.keys(division.entries).find((id) => mine.has(id))!
  const matches = allMatches(division).filter((m) => m.status !== "bye" && m.sides.some((s) => s.entryId === entryId))
  const next = matches.find((m) => m.status === "ready" || m.status === "pending")
  const results = matches.filter((m) => m.status === "completed")
  const placement = next ? undefined : division.placements.find((p) => p.entryId === entryId)

  return (
    <section aria-labelledby="my-matches-heading" className="rounded-xl border bg-card p-4">
      <h2 id="my-matches-heading" className="font-medium">
        Your matches
      </h2>
      {placement ? (
        <p className="mt-2 flex items-center gap-2 text-sm">
          {placement.placeFrom === 1 ? <LuTrophy className="size-4 text-amber-500" aria-hidden /> : null}
          {division.status === "completed" ? "You finished" : "You're out, finishing"}{" "}
          <span className="font-semibold">{formatPlacement(placement.placeFrom, placement.placeTo)}</span>
          {placement.prizeCents ? (
            <span className="text-muted-foreground">· {formatMoney(placement.prizeCents)} prize</span>
          ) : null}
        </p>
      ) : next ? (
        <div className="mt-3">
          <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Next up</p>
          <MatchCard match={next} entries={division.entries} timezone={timezone} highlightEntryIds={mine} />
          {next.status === "ready" ? (
            next.umpire ? (
              <p className="mt-2 text-xs text-muted-foreground">Umpire: {next.umpire.name}</p>
            ) : (
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">No umpire: you or your opponent keep the score.</p>
                <ButtonLink href={`/score/${next.id}` as Route} size="sm" variant="outline" className="shrink-0">
                  <LuClipboardPen aria-hidden /> Keep score
                </ButtonLink>
              </div>
            )
          ) : null}
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">Your matches will show up here.</p>
      )}
      {results.length ? (
        <ul className="mt-3 divide-y border-t">
          {results.map((m) => {
            const index = m.sides[0].entryId === entryId ? 0 : 1
            const opponent = m.sides[index === 0 ? 1 : 0].entryId
            const won = m.winnerEntryId === entryId
            return (
              <li key={m.key} className="flex items-center gap-3 py-2 text-sm">
                <ResultMark won={won} />
                <span className="w-14 shrink-0 text-muted-foreground">{m.label}</span>
                <span className="min-w-0 flex-1 truncate">
                  vs {opponent ? division.entries[opponent]?.name : "TBD"}
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">{scoreFor(m, index)}</span>
              </li>
            )
          })}
        </ul>
      ) : null}
    </section>
  )
}
