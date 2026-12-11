import type { Route } from "next"
import Link from "next/link"
import { LuTrophy } from "react-icons/lu"

import { EntryAvatar } from "@/components/bracket/match-card"
import type { DivisionView } from "@/lib/brackets/view-model"
import { formatMoney, formatPlacement } from "@/lib/format"

type Placement = DivisionView["placements"][number]

function Row({ division, p }: { division: DivisionView; p: Placement }) {
  const entry = division.entries[p.entryId]
  if (!entry) return null
  const handle = entry.kind === "player" ? entry.members[0]?.handle : null
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <span className="w-12 shrink-0 font-sans text-lg font-semibold tabular-nums">
        {formatPlacement(p.placeFrom, p.placeTo)}
      </span>
      <EntryAvatar entry={entry} />
      {handle ? (
        <Link
          href={`/players/${handle}` as Route}
          className="min-w-0 truncate text-sm font-medium underline-offset-4 hover:underline"
        >
          {entry.name}
        </Link>
      ) : (
        <span className="min-w-0 truncate text-sm font-medium">{entry.name}</span>
      )}
      {p.placeFrom === 1 && p.placeTo === 1 ? (
        <LuTrophy className="size-4 shrink-0 text-amber-500" aria-label="Champion" />
      ) : null}
      {p.prizeCents ? (
        <span className="ml-auto shrink-0 text-sm font-medium tabular-nums">{formatMoney(p.prizeCents)}</span>
      ) : null}
    </li>
  )
}

/**
 * Final places for a finished bracket, with prize money. `limit` cuts the
 * list short; `collapseAfter` keeps the rest one click away.
 */
export function Standings({
  division,
  limit,
  collapseAfter,
}: {
  division: DivisionView
  limit?: number
  collapseAfter?: number
}) {
  const rows = division.placements.slice(0, limit)
  const shown = collapseAfter ? rows.slice(0, collapseAfter) : rows
  const rest = collapseAfter ? rows.slice(collapseAfter) : []
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <ol className="divide-y">
        {shown.map((p) => (
          <Row key={p.entryId} division={division} p={p} />
        ))}
      </ol>
      {rest.length ? (
        <details className="group border-t">
          <summary className="cursor-pointer list-none px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Show all {rows.length} places</span>
            <span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <ol className="divide-y border-t">
            {rest.map((p) => (
              <Row key={p.entryId} division={division} p={p} />
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  )
}
