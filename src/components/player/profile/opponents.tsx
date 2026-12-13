import type { Route } from "next"
import Link from "next/link"

import { PlayerAvatar } from "@/components/player/player-avatar"
import { pluralize } from "@/lib/format"
import type { OpponentRecord, TeammateRecord } from "@/server/queries/player-history"

/** Opponents, each linking to the head-to-head page. */
export function OpponentList({
  title,
  rows,
  handle,
  empty,
}: {
  title: string
  rows: OpponentRecord[]
  handle: string
  empty: string
}) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <h3 className="border-b px-4 py-3 font-sans text-lg leading-none font-semibold">{title}</h3>
      {rows.length ? (
        <ul className="divide-y">
          {rows.map((o) => (
            <li key={o.userId}>
              <Link
                href={`/players/${handle}/vs/${o.handle}` as Route}
                className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50"
              >
                <PlayerAvatar name={o.fullName} photoUrl={o.photoUrl} className="size-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{o.fullName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {pluralize(o.matches, "match", "matches")}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {o.wins}-{o.losses}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">{empty}</p>
      )}
    </div>
  )
}

export function TeammateList({ rows }: { rows: TeammateRecord[] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-lg border bg-card">
      {rows.map((t) => (
        <li key={t.userId}>
          <Link
            href={`/players/${t.handle}` as Route}
            className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/50"
          >
            <PlayerAvatar name={t.fullName} photoUrl={t.photoUrl} className="size-8" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{t.fullName}</span>
            <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
              {pluralize(t.tournaments, "event")} · {t.wins}-{t.matches - t.wins}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
