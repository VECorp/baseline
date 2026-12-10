import Image from "next/image"
import Link from "next/link"
import type { CSSProperties } from "react"
import { LuArrowRight, LuBadgeCheck, LuMapPin, LuTrophy, LuUsers } from "react-icons/lu"

import { GameArt } from "@/components/art/game-art"
import { buttonVariants } from "@/components/ui/button"
import { Countdown } from "@/components/tournaments/countdown"
import { StatusChip, TournamentCover } from "@/components/tournaments/tournament-cover"
import { dateParts, formatMoney, pluralize } from "@/lib/format"
import { artFor } from "@/lib/game/art"
import { formatLabel } from "@/lib/tournaments/labels"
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

/** The tournament a list leads with: one that's live, else the next one you can still join, else the first. */
export function leadTournament<T extends Pick<TournamentSummary, "state">>(tournaments: T[]): T | undefined {
  return (
    tournaments.find((t) => t.state.kind === "live") ??
    tournaments.find((t) => t.state.kind === "open") ??
    tournaments[0]
  )
}

/** Who won, once it's over: "Won by Team Ortiz", or how many brackets crowned someone. */
function championLabel(t: TournamentSummary) {
  if (t.status !== "completed") return null
  if (t.champions.length === 1) return `Won by ${t.champions[0]}`
  return t.champions.length > 1 ? `${t.champions.length} champions` : null
}

/** "by Riverside Tennis Club" with its verified mark. */
function HostByline({ host, className }: { host: TournamentSummary["host"]; className?: string }) {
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

/** A ticket's date stub: the month in the brand color, the day in scoreboard numbers, then the day and time. */
function DateStub({
  date,
  timezone,
  size = "sm",
  className,
}: {
  date: Date
  timezone: string
  size?: "sm" | "lg"
  className?: string
}) {
  const p = dateParts(date, timezone)
  return (
    <span className={cn("flex flex-col items-center justify-center text-center leading-none", className)}>
      <span className="kicker text-brand-ink">{p.month}</span>
      <span className={cn("scoreboard", size === "lg" ? "my-1 text-7xl" : "my-0.5 text-[2.15rem]")}>{p.day}</span>
      <span className="text-[0.68rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {p.weekday}
        {size === "lg" ? ` · ${p.time}` : ""}
      </span>
      {size === "sm" ? <span className="mt-1 text-[0.68rem] text-muted-foreground tabular-nums">{p.time}</span> : null}
    </span>
  )
}

/** How full it is, as a short bar (while people can still sign up). */
function SeatsMeter({ t }: { t: TournamentSummary }) {
  const capacity = seatCapacity(t.maxEntries, t.rules.teamSize)
  const taken = seatsTaken(t.occupancy, t.rules.teamSize)
  if (t.state.kind !== "open" && t.state.kind !== "full") return null
  return (
    <span aria-hidden className="block h-1 w-12 overflow-hidden rounded-full bg-muted">
      <span
        className="block h-full grow-in rounded-full bg-brand"
        style={{ width: `${capacity ? Math.min(100, (taken / capacity) * 100) : 0}%` }}
      />
    </span>
  )
}

/**
 * A tournament in a grid, as a ticket: its cover, a date stub torn along a
 * dotted line, what and where, and the prize up for grabs.
 */
export function TournamentCard({
  tournament: t,
  timezone,
  className,
}: {
  tournament: TournamentSummary
  timezone: string
  className?: string
}) {
  const capacity = seatCapacity(t.maxEntries, t.rules.teamSize)
  const taken = seatsTaken(t.occupancy, t.rules.teamSize)
  const over = t.status === "completed" || t.status === "canceled"
  const prize = over ? null : topPrize(t)
  const champion = championLabel(t)

  return (
    <Link
      href={`/tournaments/${t.slug}`}
      style={{ "--glow": artFor(t.rules).palette.vivid } as CSSProperties}
      // min-w-0 lets the card shrink inside grid tracks so long labels truncate instead of overflowing.
      className={cn(
        "group flex min-w-0 lift flex-col overflow-hidden rounded-xl border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className
      )}
    >
      <TournamentCover tournament={t} sizes="(min-width: 1024px) 380px, (min-width: 768px) 50vw, 100vw">
        <span className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <StatusChip state={t.state} />
          {over ? null : <span className="chip-glass">{t.entryFeeCents ? formatMoney(t.entryFeeCents) : "Free"}</span>}
        </span>
      </TournamentCover>
      <span className="flex flex-1">
        <DateStub date={t.startsAt} timezone={timezone} className="w-[4.5rem] shrink-0 border-r-2 border-dashed py-3" />
        <span className="flex min-w-0 flex-1 flex-col gap-1 px-3.5 py-3">
          <span
            className={cn(
              "line-clamp-2 font-display text-xl leading-[1.1] font-bold uppercase transition-colors group-hover:text-brand-ink",
              t.status === "canceled" && "line-through decoration-2"
            )}
          >
            {t.name}
          </span>
          <span className="truncate text-sm text-muted-foreground">{formatLabel(t.rules)} · In person</span>
          <HostByline host={t.host} className="mt-auto pt-1 text-xs text-muted-foreground" />
        </span>
      </span>
      <span className="flex items-center justify-between gap-3 border-t px-3.5 py-2.5 text-sm">
        {champion ? (
          <span className="flex min-w-0 items-center gap-1.5 font-medium">
            <LuTrophy className="size-4 shrink-0 text-amber-500" aria-hidden />
            <span className="truncate">{champion}</span>
          </span>
        ) : prize ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <LuTrophy className="size-4 shrink-0 text-amber-500" aria-hidden />
            <span className="scoreboard text-lg">{formatMoney(prize.cents)}</span>
            <span className="truncate text-xs text-muted-foreground">
              {prize.label === "1st place" ? "to 1st" : "to the winner"}
            </span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">{t.prizeNote ? "Prizes inside" : "For bragging rights"}</span>
        )}
        <span className="flex shrink-0 items-center gap-2 text-muted-foreground tabular-nums">
          <SeatsMeter t={t} />
          <LuUsers className="size-4" aria-hidden />
          {over ? pluralize(taken, "player") : `${taken}/${capacity}`}
        </span>
      </span>
    </Link>
  )
}

/**
 * The tournament to look at first, as a full ticket: the event on its art,
 * torn along a dotted line from a stub with the date, the price, the prize and
 * a way in.
 */
export function FeaturedTournamentCard({
  tournament: t,
  timezone,
  className,
}: {
  tournament: TournamentSummary
  timezone: string
  className?: string
}) {
  const capacity = seatCapacity(t.maxEntries, t.rules.teamSize)
  const taken = seatsTaken(t.occupancy, t.rules.teamSize)
  const prize = topPrize(t)
  const isTeams = t.rules.teamSize > 1
  return (
    <Link
      href={`/tournaments/${t.slug}`}
      style={{ "--glow": artFor(t.rules).palette.vivid } as CSSProperties}
      className={cn(
        "group relative grid min-w-0 lift overflow-hidden rounded-2xl border bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:grid-cols-[minmax(0,1fr)_16.5rem]",
        className
      )}
    >
      {/* The event, on its art. */}
      <span className="relative isolate flex min-h-[17rem] flex-col justify-end gap-2 overflow-hidden bg-stage p-5 text-white sm:min-h-[20rem] sm:p-7">
        <span aria-hidden className="absolute inset-0 -z-10 art-zoom">
          {t.coverUrl ? (
            <Image
              src={t.coverUrl}
              alt=""
              fill
              preload
              sizes="(min-width: 1152px) 760px, (min-width: 768px) 65vw, 100vw"
              className="object-cover"
            />
          ) : (
            <GameArt modeName={t.rules.modeName} formatName={t.rules.formatName} variant="banner" seed={t.slug} />
          )}
        </span>
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/45 to-black/10" />
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/60 to-transparent" />
        <span className="absolute inset-x-0 top-0 flex flex-wrap items-start gap-1.5 p-4 sm:p-5">
          <StatusChip state={t.state} />
          <span className="chip-glass">
            <LuMapPin className="size-3.5" aria-hidden />
            In person
          </span>
        </span>
        <span className="max-w-xl font-display text-[2rem] leading-[1] font-bold text-balance uppercase [text-shadow:0_2px_24px_rgb(0_0_0/0.5)] sm:text-[2.75rem]">
          {t.name}
        </span>
        <span className="text-sm text-white/85 sm:text-base">
          {[t.rules.gameName, formatLabel(t.rules), isTeams ? `teams of ${t.rules.teamSize}` : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <HostByline host={t.host} className="text-sm text-white/75" />
      </span>

      {/* The stub, torn along a dotted line (notches bitten out at its ends). */}
      <span className="relative flex flex-col gap-4 border-t-2 border-dashed p-5 sm:p-6 md:border-t-0 md:border-l-2">
        <span aria-hidden className="absolute -top-3 -left-3 size-6 rounded-full border bg-background" />
        <span
          aria-hidden
          className="absolute -top-3 -right-3 size-6 rounded-full border bg-background md:top-auto md:right-auto md:-bottom-3 md:-left-3"
        />
        <DateStub date={t.startsAt} timezone={timezone} size="lg" />
        <dl className="flex flex-col gap-1.5 border-y border-dashed py-3 text-sm">
          <StubRow label="Entry" value={t.entryFeeCents ? formatMoney(t.entryFeeCents) : "Free"} />
          {prize ? (
            <StubRow
              label={prize.label === "1st place" ? "1st place" : "Winner takes"}
              value={formatMoney(prize.cents)}
              accent
            />
          ) : t.prizeNote ? (
            <StubRow label="Prizes" value="See inside" />
          ) : null}
          <StubRow label="Players" value={`${taken}/${capacity}`} />
        </dl>
        <span className="mt-auto flex flex-col items-center gap-2">
          <span className={cn(buttonVariants({ variant: "brand", size: "lg" }), "w-full")}>
            {t.state.kind === "open" ? "Grab a spot" : "View tournament"}
            <LuArrowRight
              data-icon="inline-end"
              aria-hidden
              className="transition-transform group-hover:translate-x-0.5"
            />
          </span>
          <Countdown to={t.startsAt} className="text-xs text-muted-foreground" />
        </span>
      </span>
    </Link>
  )
}

function StubRow({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[0.7rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{label}</dt>
      <dd className={cn("scoreboard text-2xl", accent && "text-brand-ink")}>{value}</dd>
    </div>
  )
}
