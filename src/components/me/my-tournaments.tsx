import type { Route } from "next"
import Link from "next/link"
import { LuArrowRight, LuChevronRight } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { FormatSwatch } from "@/components/tournaments/format-swatch"
import { Badge } from "@/components/ui/badge"
import { formatDateTime } from "@/lib/format"
import type { MyTournamentRow } from "@/server/queries/my-registrations"

function statusBadge(row: MyTournamentRow) {
  if (row.status === "refunded") return <Badge variant="secondary">Refunded</Badge>
  if (row.manualPayment === "send") return <Badge variant="outline">Pay to finish</Badge>
  if (row.manualPayment === "check") return <Badge variant="outline">Payment sent</Badge>
  if (row.status === "pending") return <Badge variant="outline">Payment pending</Badge>
  if (row.tournament.status === "in_progress") return <Badge>Live</Badge>
  if (row.tournament.status === "completed") return <Badge variant="secondary">Final</Badge>
  if (row.tournament.status === "canceled") return <Badge variant="secondary">Canceled</Badge>
  return <Badge variant="outline">Registered</Badge>
}

export function MyTournaments({ rows, timezone }: { rows: MyTournamentRow[]; timezone: string }) {
  const upcoming = rows.filter(
    (r) => r.status !== "refunded" && ["published", "in_progress"].includes(r.tournament.status)
  )
  const past = rows.filter((r) => !upcoming.includes(r)).reverse()

  return (
    <section className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-medium">My tournaments</h2>
        <ButtonLink href="/tournaments" variant="ghost" size="sm">
          Find more <LuArrowRight data-icon="inline-end" aria-hidden />
        </ButtonLink>
      </div>
      {rows.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">
            You haven&apos;t joined a tournament yet. Browse what&apos;s coming up.
          </p>
          <ButtonLink href="/tournaments">
            Browse tournaments <LuArrowRight data-icon="inline-end" aria-hidden />
          </ButtonLink>
        </div>
      ) : (
        <>
          {upcoming.length ? (
            <TournamentList rows={upcoming} timezone={timezone} />
          ) : (
            <p className="text-sm text-muted-foreground">Nothing coming up.</p>
          )}
          {past.length ? (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Past</h3>
              <TournamentList rows={past} timezone={timezone} />
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}

function TournamentList({ rows, timezone }: { rows: MyTournamentRow[]; timezone: string }) {
  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {rows.map((row) => (
        <li key={row.registrationId}>
          <Link
            href={`/me/tournaments/${row.tournament.slug}` as Route}
            className="flex items-center gap-3 p-3 transition-colors hover:bg-muted/50"
          >
            <FormatSwatch
              formatName={row.tournament.formatName}
              modeName={row.tournament.modeName}
              seed={row.tournament.slug}
            />
            <span className="grid min-w-0 flex-1 leading-tight">
              <span className="truncate text-sm font-medium">{row.tournament.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {formatDateTime(row.tournament.startsAt, timezone)}
                {row.teamName ? ` · Team ${row.teamName}` : ""}
              </span>
            </span>
            {statusBadge(row)}
            <LuChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  )
}
