import type { Route } from "next"
import Link from "next/link"
import { LuBadgeCheck } from "react-icons/lu"

import { StatusChip } from "@/components/tournaments/tournament-cover"
import { dateParts, formatMoney } from "@/lib/format"
import { formatLabel } from "@/lib/tournaments/labels"
import { TierLabel } from "@/components/rating/rating"
import { tierByKey } from "@/lib/rating/tiers"
import { prizeSnapshot } from "@/lib/tournaments/prizes"
import { seatCapacity, seatsTaken } from "@/lib/tournaments/registration-state"
import { cn } from "@/lib/utils"
import type { TournamentSummary } from "@/server/queries/tournaments"

type PrizeInput = Pick<
  TournamentSummary,
  "payoutKind" | "payoutPlaces" | "entryFeeCents" | "maxEntries" | "rules" | "prizeCapMultiple" | "poolCents"
>

/** What 1st place takes: a fixed prize, or the winner's share of entry fees so far (or at most, before any). */
export function topPrize(t: PrizeInput): { cents: number; label: string } | null {
  const first = t.payoutPlaces[0]
  if (!first) return null
  if (t.payoutKind === "fixed") return first.amountCents ? { cents: first.amountCents, label: "1st place" } : null
  const { outlook } = prizeSnapshot(t)
  if (!outlook) return null
  return outlook.now.entryCents
    ? { cents: outlook.now.entryCents, label: "Winner takes" }
    : { cents: outlook.max.entryCents, label: "Winner takes up to" }
}

/** "by Riverside Tennis Club" with its verified mark. */
export function HostByline({ host, className }: { host: TournamentSummary["host"]; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1 truncate", className)}>
      <span className="truncate">
        by <span className="font-semibold">{host.name}</span>
      </span>
      {host.verified ? (
        <>
          <LuBadgeCheck className="size-3.5 shrink-0 text-brand" aria-hidden />
          <span className="sr-only">(verified host)</span>
        </>
      ) : null}
    </span>
  )
}

function Fact({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

/** One tournament as a calendar row: the date, what and where, then entry, prize and players. */
function TournamentRow({ tournament: t, timezone }: { tournament: TournamentSummary; timezone: string }) {
  const p = dateParts(t.startsAt, timezone)
  const over = t.status === "completed" || t.status === "canceled"
  const capacity = seatCapacity(t.maxEntries, t.rules.teamSize)
  const taken = seatsTaken(t.occupancy, t.rules.teamSize)
  const prize = over ? null : topPrize(t)
  const champion = t.status === "completed" && t.champions.length === 1 ? t.champions[0] : null
  return (
    <Link
      href={`/tournaments/${t.slug}` as Route}
      className="group grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-4 gap-y-3 px-4 py-4 transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/50 sm:px-5 md:grid-cols-[3.75rem_minmax(0,1fr)_20rem] md:items-center"
    >
      <span className="flex flex-col items-center rounded-md border py-1.5 leading-none">
        <span className="text-[0.65rem] font-medium text-muted-foreground uppercase">{p.month}</span>
        <span className="my-1 text-xl font-semibold tabular-nums">{p.day}</span>
        <span className="text-[0.65rem] text-muted-foreground">{p.weekday}</span>
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span
          className={cn(
            "truncate font-semibold underline-offset-4 group-hover:underline",
            t.status === "canceled" && "line-through"
          )}
        >
          {t.name}
        </span>
        <span className="truncate text-sm text-muted-foreground">
          {formatLabel(t.rules)} · {p.time}
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5 text-xs text-muted-foreground">
          <StatusChip state={t.state} />
          {t.tier ? <TierLabel tier={tierByKey(t.tier)} className="text-foreground" /> : null}
          <HostByline host={t.host} />
        </span>
      </span>
      <dl className="col-start-2 grid grid-cols-3 gap-4 md:col-start-auto md:text-right">
        <Fact label="Entry" value={t.entryFeeCents ? formatMoney(t.entryFeeCents) : "Free"} />
        {champion ? (
          <Fact label="Winner" value={champion} />
        ) : (
          <Fact
            label={prize?.label === "1st place" ? "1st place" : "To winner"}
            value={prize ? formatMoney(prize.cents) : t.prizeNote ? "Prizes" : "-"}
          />
        )}
        <Fact label="Players" value={over ? String(taken) : `${taken}/${capacity}`} />
      </dl>
    </Link>
  )
}

/** Tournaments as a calendar list, like a pro tour's schedule. */
export function TournamentList({
  tournaments,
  timezone,
  className,
}: {
  tournaments: TournamentSummary[]
  timezone: string
  className?: string
}) {
  return (
    <ul className={cn("divide-y overflow-hidden rounded-lg border bg-card", className)}>
      {tournaments.map((t) => (
        <li key={t.id}>
          <TournamentRow tournament={t} timezone={timezone} />
        </li>
      ))}
    </ul>
  )
}
