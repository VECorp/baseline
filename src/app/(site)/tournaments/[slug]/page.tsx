import type { Metadata, Route } from "next"
import Image from "next/image"
import Link from "next/link"
import { notFound } from "next/navigation"
import { after } from "next/server"
import { cache, type CSSProperties, Suspense } from "react"
import {
  LuBadgeCheck,
  LuCalendar,
  LuCalendarPlus,
  LuClock,
  LuGift,
  LuGitFork,
  LuMapPin,
  LuTv,
  LuUsers,
} from "react-icons/lu"

import { GameArt } from "@/components/art/game-art"
import { Standings } from "@/components/bracket/standings"
import { HostAvatar } from "@/components/hosts/host-avatar"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { Hero, HeroTicker } from "@/components/site/hero"
import { SectionNav, type SectionNavItem } from "@/components/site/section-nav"
import { Countdown } from "@/components/tournaments/countdown"
import { LivePrize } from "@/components/tournaments/live-prize"
import { PayoutTable } from "@/components/tournaments/payout-table"
import { RegisterPanel } from "@/components/tournaments/register-panel"
import { StatusChip } from "@/components/tournaments/tournament-cover"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDateTime, formatMoney, pluralize } from "@/lib/format"
import { artFor } from "@/lib/game/art"
import { slugify } from "@/lib/slug"
import { streamKind } from "@/lib/tournaments/input"
import { formatLabel } from "@/lib/tournaments/labels"
import { prizeRuleFor, prizeSnapshot } from "@/lib/tournaments/prizes"
import { seatCapacity, seatsTaken } from "@/lib/tournaments/registration-state"
import { cn } from "@/lib/utils"
import { getTournamentBrackets } from "@/server/queries/brackets"
import { getAppTimezone } from "@/server/queries/settings"
import { getHeldSpots, getWaitlistLength } from "@/server/queries/waitlist"
import { getTournamentBySlug, listEntrants, type Entrant } from "@/server/queries/tournaments"
import { autoGenerateIfDue } from "@/server/services/automation"
import { fillOpenSpots } from "@/server/services/waitlist"

const loadTournament = cache((slug: string) => getTournamentBySlug(slug))

export async function generateMetadata({ params }: PageProps<"/tournaments/[slug]">): Promise<Metadata> {
  const { slug } = await params
  const t = await loadTournament(slug)
  if (!t) return { title: "Tournament not found" }
  return {
    title: t.name,
    description: `${t.rules.gameName} ${formatLabel(t.rules)} in person, hosted by ${t.host.name}. ${t.entryFeeCents ? `${formatMoney(t.entryFeeCents)} entry.` : "Free entry."}`,
  }
}

export default function TournamentPage({ params }: PageProps<"/tournaments/[slug]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <TournamentDetail params={params} />
    </Suspense>
  )
}

function DetailSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-[18rem] rounded-none sm:h-[20rem] lg:h-[23rem]" />
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_22rem]">
        <Skeleton className="h-80 rounded-2xl" />
        {/* The ticket (prize, fee, register) comes first on phones. */}
        <Skeleton className="order-first h-56 rounded-2xl lg:order-none" />
      </div>
    </div>
  )
}

async function TournamentDetail({ params }: { params: PageProps<"/tournaments/[slug]">["params"] }) {
  const { slug } = await params
  const t = await loadTournament(slug)
  if (!t) notFound()
  // Registration just closed and nobody has drafted the brackets yet: do it after this response.
  if (t.bracketsDue) after(() => autoGenerateIfDue(t.id))
  const [timezone, entrants, results, waiting, held] = await Promise.all([
    getAppTimezone(),
    listEntrants(t.id),
    t.status === "completed" ? getTournamentBrackets(t.id) : [],
    t.status === "published" ? getWaitlistLength(t.id) : 0,
    t.status === "published" ? getHeldSpots(t.id, new Date()) : 0,
  ])
  // Someone is waiting: let them in if a spot opened (or an offer nobody took ran out).
  if (waiting > 0) after(() => fillOpenSpots(t.id, new Date()))
  const capacity = seatCapacity(t.maxEntries, t.rules.teamSize)
  const taken = seatsTaken(t.occupancy, t.rules.teamSize)
  const isTeams = t.rules.teamSize > 1
  const fullPool = t.entryFeeCents * capacity
  // Capacity and the deadline only matter while people can still sign up.
  const signingUp = t.state.kind === "open" || t.state.kind === "full"
  // Percent prizes grow with every entry: show the winner's prize, live.
  const livePrize = t.payoutKind === "percent" && t.entryFeeCents > 0 && t.payoutPlaces.length ? prizeSnapshot(t) : null
  const prizeRule = prizeRuleFor(t)
  const prizeCapCents = prizeRule.capPerPlayerCents
  const bracketsOut = t.state.kind === "posted" || t.state.kind === "live" || t.state.kind === "completed"
  const played = t.status === "completed"

  const sections: SectionNavItem[] = [
    ...(results.length ? [{ id: "results", label: "Results" }] : []),
    ...(t.description ? [{ id: "about", label: "About" }] : []),
    { id: "prizes", label: "Prizes" },
    { id: "players", label: played ? "Who played" : "Who's playing" },
  ]

  return (
    <article style={{ "--glow": artFor(t.rules).palette.vivid } as CSSProperties}>
      <Hero
        art={
          t.coverUrl ? (
            <Image src={t.coverUrl} alt="" fill preload sizes="100vw" className="object-cover" />
          ) : (
            <GameArt modeName={t.rules.modeName} formatName={t.rules.formatName} variant="banner" seed={t.slug} />
          )
        }
        kicker={
          <>
            <StatusChip state={t.state} />
            {t.rules.modeName ? (
              // More tournaments on this surface.
              <Link
                href={`/tournaments?mode=${slugify(t.rules.modeName)}` as Route}
                className="chip-glass transition-colors outline-none hover:bg-black/60 focus-visible:underline focus-visible:underline-offset-2"
              >
                {t.rules.modeName}
              </Link>
            ) : null}
            <span className="chip-glass">
              {t.entryFeeCents ? `${formatMoney(t.entryFeeCents)} entry` : "Free entry"}
            </span>
          </>
        }
        title={<span className={cn(t.status === "canceled" && "line-through decoration-4")}>{t.name}</span>}
      >
        <HeroTicker
          items={[
            <span key="format">
              {t.rules.formatName}
              {isTeams ? ` · teams of ${t.rules.teamSize}` : ""}
            </span>,
            <span key="when" className="flex items-center gap-1.5">
              <LuCalendar className="size-3.5 shrink-0" aria-hidden /> {formatDateTime(t.startsAt, timezone)}
            </span>,
            <span key="where" className="flex items-center gap-1.5">
              <LuMapPin className="size-3.5 shrink-0" aria-hidden />
              In person
            </span>,
          ]}
        />
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/80">
          <p className="flex items-center gap-2">
            <HostAvatar host={t.host} className="size-6 rounded-md after:rounded-md [&_svg]:size-3.5" />
            <span>
              Hosted by <span className="font-semibold text-white">{t.host.name}</span>
              {t.host.verified ? (
                <>
                  <LuBadgeCheck className="ml-1 inline size-4 align-[-0.2em] text-brand-bright" aria-hidden />
                  <span className="sr-only">(verified host)</span>
                </>
              ) : null}
            </span>
          </p>
          <a
            href={`/tournaments/${t.slug}/calendar`}
            className="inline-flex items-center gap-1.5 underline-offset-4 hover:text-white hover:underline"
          >
            <LuCalendarPlus className="size-4" aria-hidden /> Add to calendar
          </a>
          {t.streamUrl ? (
            <a
              href={t.streamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 underline-offset-4 hover:text-white hover:underline"
            >
              <LuTv className="size-4" aria-hidden /> Watch live
              {streamKind(t.streamUrl) === "twitch" ? " on Twitch" : ""}
            </a>
          ) : null}
          <span>Registered players get the court details</span>
        </div>
      </Hero>

      <SectionNav label="On this page" items={sections} />

      <div className="mx-auto grid max-w-6xl items-start gap-8 px-4 py-8 sm:px-6 md:py-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
        <div className="flex min-w-0 flex-col gap-10">
          {results.length ? (
            <section id="results" aria-labelledby="results-heading" className="scroll-mt-28">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="results-heading" className="section-title text-[1.75rem]">
                  Results
                </h2>
                <Link
                  href={`/tournaments/${t.slug}/bracket` as Route}
                  className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Full bracket
                </Link>
              </div>
              <div className="mt-4">
                <Standings division={results[0]} limit={4} />
              </div>
            </section>
          ) : null}

          {t.description ? (
            <section id="about" aria-labelledby="about-heading" className="scroll-mt-28">
              <h2 id="about-heading" className="section-title text-[1.75rem]">
                About
              </h2>
              <p className="mt-3 text-pretty whitespace-pre-line text-muted-foreground sm:text-lg">{t.description}</p>
            </section>
          ) : null}

          <section id="prizes" aria-labelledby="prizes-heading" className="scroll-mt-28">
            <h2 id="prizes-heading" className="section-title text-[1.75rem]">
              Prizes
            </h2>
            <p className="mt-1 mb-4 text-sm text-muted-foreground">
              {t.payoutKind === "percent"
                ? `A share of the entry fees from everyone who's in, rounded up to the dollar for each player${
                    prizeCapCents ? `, up to ${formatMoney(prizeCapCents)} a player` : ""
                  }. It grows with every entry.`
                : t.payoutPlaces.length || t.prizeNote
                  ? `Provided by ${t.host.name}.`
                  : null}
            </p>
            {t.payoutPlaces.length || !t.prizeNote ? (
              <PayoutTable
                kind={t.payoutKind}
                places={t.payoutPlaces}
                poolCents={t.poolCents}
                poolLabel={`Based on ${formatMoney(t.poolCents)} in entry fees so far${
                  signingUp ? ` (${formatMoney(fullPool)} with a full field)` : ""
                }.`}
                rule={prizeRule}
                teamSize={t.rules.teamSize}
              />
            ) : null}
            {t.prizeNote ? (
              <p
                className={cn(
                  "flex items-center gap-3 rounded-xl border bg-card px-4 py-3",
                  t.payoutPlaces.length && "mt-3"
                )}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-brand-ink">
                  <LuGift className="size-4" aria-hidden />
                </span>
                <span className="font-medium">{t.prizeNote}</span>
              </p>
            ) : null}
          </section>

          <EntrantsSection entrants={entrants} isTeams={isTeams} played={played} />
        </div>

        <aside
          aria-label="Registration"
          className="relative order-first flex flex-col gap-4 overflow-hidden rounded-2xl border bg-card p-5 shadow-[0_24px_60px_-30px_var(--glow)] lg:sticky lg:top-32 lg:order-none"
        >
          {/* The court surface's light along the ticket's top edge. */}
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-(--glow) via-brand to-(--glow)"
          />
          {livePrize ? (
            <>
              <LivePrize slug={t.slug} initial={livePrize} teamSize={t.rules.teamSize} live={signingUp} />
              <Separator />
            </>
          ) : null}
          <div className="flex items-baseline justify-between">
            <span className="scoreboard text-5xl">{t.entryFeeCents ? formatMoney(t.entryFeeCents) : "Free"}</span>
            <span className="text-sm text-muted-foreground">{t.entryFeeCents ? "per player" : "entry"}</span>
          </div>
          {signingUp ? (
            <>
              <div className="flex flex-col gap-2 text-sm">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <LuUsers className="size-4" aria-hidden /> {taken} of {capacity} players
                    {held ? ` · ${held} held for the wait list` : ""}
                  </span>
                  {isTeams ? <span>{t.maxEntries} teams max</span> : null}
                </div>
                <Progress
                  value={capacity ? (taken / capacity) * 100 : 0}
                  aria-label="Spots filled"
                  className="[&_[data-slot=progress-indicator]]:bg-brand [&_[data-slot=progress-track]]:h-1.5"
                />
              </div>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <LuClock className="size-4 shrink-0" aria-hidden /> Registration closes{" "}
                {formatDateTime(t.registrationDeadline, timezone)}
              </p>
              {t.state.kind === "open" ? (
                <Countdown to={t.registrationDeadline} label="Closes in" className="text-sm text-muted-foreground" />
              ) : null}
            </>
          ) : (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <LuUsers className="size-4" aria-hidden /> {pluralize(entrants.length, "player")}
              {t.state.kind === "closed"
                ? ` · registration closed ${formatDateTime(t.registrationDeadline, timezone)}`
                : ""}
            </p>
          )}
          <Suspense fallback={<Skeleton className="h-11 w-full" />}>
            <RegisterPanel tournament={t} timezone={timezone} />
          </Suspense>
          {bracketsOut && !played ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <LuGitFork className="size-3.5" aria-hidden /> The bracket is out: follow every match live.
            </p>
          ) : null}
        </aside>
      </div>
    </article>
  )
}

function EntrantsSection({ entrants, isTeams, played }: { entrants: Entrant[]; isTeams: boolean; played: boolean }) {
  const teams = new Map<string, Entrant[]>()
  const solos: Entrant[] = []
  for (const e of entrants) {
    if (isTeams && e.teamName) teams.set(e.teamName, [...(teams.get(e.teamName) ?? []), e])
    else solos.push(e)
  }
  return (
    <section id="players" aria-labelledby="players-heading" className="scroll-mt-28">
      <h2 id="players-heading" className="section-title text-[1.75rem]">
        {played ? "Who played" : "Who's playing"}{" "}
        <span className="font-semibold text-muted-foreground">· {pluralize(entrants.length, "player")}</span>
      </h2>
      {entrants.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Nobody yet. Be the first to sign up!
        </p>
      ) : (
        <div className="mt-4 flex flex-col gap-5">
          {teams.size ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {[...teams.entries()].map(([name, members]) => (
                <li key={name} className="rounded-2xl border bg-card p-4">
                  <p className="flex items-center justify-between gap-2">
                    <span className="font-display text-xl leading-none font-bold uppercase">Team {name}</span>
                    <span className="text-xs text-muted-foreground">{pluralize(members.length, "player")}</span>
                  </p>
                  <ul className="mt-3 flex flex-col gap-1">
                    {members.map((e) => (
                      <li key={e.userId}>
                        <EntrantLink entrant={e} />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : null}
          {solos.length ? (
            <div>
              {isTeams ? <p className="mb-2 text-sm font-medium text-muted-foreground">Solo sign-ups</p> : null}
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {solos.map((e) => (
                  <li key={e.userId}>
                    <EntrantLink entrant={e} boxed />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}

function EntrantLink({ entrant: e, boxed = false }: { entrant: Entrant; boxed?: boolean }) {
  return (
    <Link
      href={`/players/${e.handle}` as Route}
      className={cn(
        "group flex items-center gap-2.5 rounded-xl p-2 transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50",
        boxed && "border bg-card hover:border-foreground/20"
      )}
    >
      <PlayerAvatar
        name={e.fullName}
        photoUrl={e.photoUrl}
        className="size-9 ring-2 ring-transparent transition-shadow group-hover:ring-(--glow)"
      />
      <span className="truncate text-sm font-medium">{e.fullName}</span>
    </Link>
  )
}
