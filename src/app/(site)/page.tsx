import type { Route } from "next"
import Image from "next/image"
import Link from "next/link"
import type { CSSProperties } from "react"
import { Suspense } from "react"
import {
  LuArrowRight,
  LuCalendar,
  LuCalendarClock,
  LuGlobe,
  LuIdCard,
  LuStar,
  LuTicket,
  LuTrophy,
  LuUsers,
  LuWallet,
} from "react-icons/lu"

import { GameArt } from "@/components/art/game-art"
import { emblemFor } from "@/components/art/mode-emblems"
import { ButtonLink } from "@/components/button-link"
import { PlayerCardLink } from "@/components/player-card/player-card-link"
import { CardGridSkeleton } from "@/components/skeletons"
import { Carousel, type CarouselSlide } from "@/components/site/carousel"
import { HeroTicker } from "@/components/site/hero"
import { BaselineMark } from "@/components/site/logo"
import { SectionHeading } from "@/components/site/section-heading"
import { Shelf } from "@/components/site/shelf"
import { Countdown } from "@/components/tournaments/countdown"
import {
  FeaturedTournamentCard,
  leadTournament,
  TournamentCard,
  topPrize,
} from "@/components/tournaments/tournament-card"
import { StatusChip } from "@/components/tournaments/tournament-cover"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { formatCompactMoney, formatDateTime, formatMoney } from "@/lib/format"
import { artFor, BRAND_ART } from "@/lib/game/art"
import { formatLabel } from "@/lib/tournaments/labels"
import { seatCapacity, seatsTaken } from "@/lib/tournaments/registration-state"
import { cn } from "@/lib/utils"
import { listDirectoryPlayers } from "@/server/queries/directory"
import { getCommunityStats, getHomeModes, getHomeTournaments, type HomeMode } from "@/server/queries/home"
import { getAppTimezone } from "@/server/queries/settings"
import type { TournamentSummary } from "@/server/queries/tournaments"

const STEPS = [
  {
    icon: LuIdCard,
    title: "Build your card",
    body: "Add your photo, your rank and your main role. Your player card tracks every win, streak and title.",
  },
  {
    icon: LuTicket,
    title: "Join a tournament",
    body: "Pick a mode and a format and grab your spot. Sign up solo or bring your own team.",
  },
  {
    icon: LuTrophy,
    title: "Play and get paid",
    body: "Fair brackets, lobby details when it's time to play, live results and prize money for the podium.",
  },
]

export default function HomePage() {
  return (
    <>
      <h1 className="sr-only">Baseline: online League of Legends tournaments for real prize money</h1>
      <Suspense fallback={<Skeleton className="h-[30rem] rounded-none sm:h-[34rem] lg:h-[36rem]" />}>
        <Spotlight />
      </Suspense>

      <section aria-labelledby="intro-heading" className="relative overflow-hidden border-b">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-grid" />
        <BaselineMark className="pointer-events-none absolute -top-28 right-[-120px] hidden w-[560px] [mask-image:linear-gradient(to_right,transparent,black_40%),linear-gradient(to_bottom,black_50%,transparent)] [mask-composite:intersect] text-foreground/[0.05] md:block" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:py-20">
          <div>
            <Badge variant="secondary" className="mb-5 gap-1.5">
              <span className="size-1.5 rounded-full bg-brand" aria-hidden />
              League of Legends · Online · Real prize money
            </Badge>
            <h2 id="intro-heading" className="headline text-[2.1rem] leading-[0.98] sm:text-5xl lg:text-[3.25rem]">
              Climb the bracket. Defend your <span className="text-brand">baseline.</span>
            </h2>
            <p className="mt-5 max-w-xl text-base text-pretty text-muted-foreground sm:text-lg">
              Online League of Legends tournaments for every rank, from Iron to Master. We build fair brackets from your
              rank and record. You bring the plays.
            </p>
            <div className="mt-8 flex flex-col gap-2.5 sm:flex-row">
              <ButtonLink href="/tournaments" size="lg" variant="brand" className="px-4">
                Browse tournaments
                <LuArrowRight data-icon="inline-end" aria-hidden />
              </ButtonLink>
              <ButtonLink href="/me/card" size="lg" variant="outline" className="px-4">
                Create your player card
              </ButtonLink>
            </div>
          </div>
          <Suspense
            fallback={<CardGridSkeleton count={4} className="grid-cols-2 md:grid-cols-2" itemClassName="h-28" />}
          >
            <CommunityNumbers />
          </Suspense>
        </div>
      </section>

      <section aria-labelledby="upcoming-heading" className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 md:pt-20">
        <SectionHeading
          id="upcoming-heading"
          title="On now and coming up"
          description="Follow live brackets, or grab a spot while there's room."
          action={<ViewAll href="/tournaments" label="All tournaments" />}
        />
        <Suspense
          fallback={
            <div className="mt-6 flex flex-col gap-4">
              <Skeleton className="h-80 rounded-2xl" />
              <CardGridSkeleton count={3} className="md:grid-cols-2 lg:grid-cols-3" itemClassName="h-80" />
            </div>
          }
        >
          <Upcoming />
        </Suspense>
      </section>

      <section aria-labelledby="modes-heading" className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 md:pt-20">
        <SectionHeading
          id="modes-heading"
          title="Pick your mode"
          description="Every tournament is played online. Choose a map, then a format."
        />
        <Suspense fallback={<CardGridSkeleton count={2} className="mt-6 gap-4" itemClassName="h-72 rounded-2xl" />}>
          <GameModes />
        </Suspense>
      </section>

      <section aria-labelledby="players-heading" className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 md:pt-20">
        <SectionHeading
          id="players-heading"
          title="Top players"
          description="The most wins on Baseline. Every card is a profile: open one."
          action={<ViewAll href="/leaderboards" label="Leaderboards" />}
        />
        <Suspense
          fallback={<CardGridSkeleton count={4} className="mt-6 grid-cols-2 lg:grid-cols-4" itemClassName="h-80" />}
        >
          <TopPlayers />
        </Suspense>
      </section>

      <section aria-labelledby="how-heading" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
        <SectionHeading id="how-heading" title="How it works" description="Three steps from sign-up to the podium." />
        <ol className="relative mt-8 grid gap-4 md:grid-cols-3">
          {/* The track the steps sit on. */}
          <span
            aria-hidden
            className="absolute top-11 right-[16%] left-[16%] hidden h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent md:block"
          />
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="group relative overflow-hidden rounded-2xl border bg-card p-6 transition-colors hover:border-brand/40"
            >
              {/* The big step number is decoration (the list is numbered), drawn by CSS so it isn't text. */}
              <span
                aria-hidden
                data-step={`0${index + 1}`}
                className="absolute -top-5 -right-1 scoreboard text-[6.5rem] text-foreground/[0.045] transition-colors group-hover:text-brand/10 before:content-[attr(data-step)]"
              />
              <span className="relative flex h-[3.2rem] w-11 items-center justify-center bg-brand text-brand-foreground hex">
                <step.icon className="size-5" aria-hidden />
              </span>
              <h3 className="relative mt-5 font-display text-2xl leading-[1.1] font-bold uppercase">{step.title}</h3>
              <p className="relative mt-1.5 text-sm text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="cta-heading" className="px-4 pb-14 sm:px-6 md:pb-20">
        <div className="relative isolate mx-auto max-w-6xl overflow-hidden bg-stage text-white [--chamfer:1.5rem] chamfer">
          <GameArt variant="banner" seed="join" style={BRAND_ART} className="-z-10" />
          <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/50 to-black/10" />
          <div className="flex flex-col items-start gap-5 px-6 py-12 sm:px-10 md:flex-row md:items-center md:justify-between md:py-14">
            <div className="max-w-xl">
              <h2 id="cta-heading" className="headline text-4xl leading-[0.95] sm:text-5xl">
                Every champion needs a player card
              </h2>
              <p className="mt-3 text-white/80">
                It takes two minutes. Your record, streaks and titles fill in as you play.
              </p>
            </div>
            <ButtonLink href="/me/card" variant="brand" size="lg" className="px-5">
              Make my player card
              <LuArrowRight data-icon="inline-end" aria-hidden />
            </ButtonLink>
          </div>
        </div>
      </section>
    </>
  )
}

function ViewAll({ href, label }: { href: "/tournaments" | "/leaderboards"; label: string }) {
  return (
    <ButtonLink href={href} variant="ghost" className="text-muted-foreground hover:text-foreground">
      {label} <LuArrowRight data-icon="inline-end" aria-hidden />
    </ButtonLink>
  )
}

/** The carousel: featured tournaments, or the next few when nothing is featured. */
async function Spotlight() {
  const [{ spotlight, featured }, timezone] = await Promise.all([getHomeTournaments(), getAppTimezone()])
  if (!spotlight.length) {
    return (
      <div className="relative isolate h-[22rem] overflow-hidden bg-stage sm:h-[26rem]">
        <GameArt variant="banner" seed="home" style={BRAND_ART} className="-z-10" />
      </div>
    )
  }
  const slides: CarouselSlide[] = spotlight.map((t, index) => ({
    id: t.id,
    label: t.name,
    art: t.coverUrl ? (
      <Image src={t.coverUrl} alt="" fill preload={index === 0} sizes="100vw" className="object-cover" />
    ) : (
      <GameArt modeName={t.rules.modeName} formatName={t.rules.formatName} variant="banner" seed={t.slug} />
    ),
    caption: formatDateTime(t.startsAt, timezone),
    content: <SpotlightSlide tournament={t} timezone={timezone} featured={featured} />,
  }))
  return <Carousel label={featured ? "Featured tournaments" : "Coming up"} slides={slides} />
}

function SpotlightSlide({
  tournament: t,
  timezone,
  featured,
}: {
  tournament: TournamentSummary
  timezone: string
  featured: boolean
}) {
  const prize = topPrize(t)
  const capacity = seatCapacity(t.maxEntries, t.rules.teamSize)
  const taken = seatsTaken(t.occupancy, t.rules.teamSize)
  return (
    // On big screens the "Up next" schedule sits at the right, so the slide keeps clear of it.
    <div className="mx-auto flex min-h-[31rem] max-w-6xl flex-col justify-end gap-4 px-4 pt-24 pb-28 sm:min-h-[34rem] sm:px-6 sm:pb-32 lg:min-h-[37rem] lg:pr-[22rem] lg:pb-16">
      <div className="flex flex-wrap items-center gap-1.5">
        {featured ? (
          <span className="chip-glass bg-brand text-brand-foreground backdrop-blur-none">
            <LuStar className="size-3.5 fill-current" aria-hidden /> Featured
          </span>
        ) : null}
        <StatusChip state={t.state} />
      </div>
      <h2 className="max-w-4xl headline text-[2.6rem] leading-[0.95] [text-shadow:0_4px_40px_rgb(0_0_0/0.5)] sm:text-6xl lg:text-7xl">
        {t.name}
      </h2>
      <HeroTicker
        items={[
          <span key="when" className="flex items-center gap-1.5">
            <LuCalendar className="size-3.5 shrink-0" aria-hidden />
            {formatDateTime(t.startsAt, timezone)}
          </span>,
          <span key="format">{formatLabel(t.rules)}</span>,
          <span key="where" className="flex items-center gap-1.5">
            <LuGlobe className="size-3.5 shrink-0" aria-hidden />
            Online
          </span>,
        ]}
      />
      <dl className="flex flex-wrap gap-x-8 gap-y-3 pt-1">
        <SlideFact label="Entry" value={t.entryFeeCents ? formatMoney(t.entryFeeCents) : "Free"} />
        {prize ? (
          <SlideFact
            label={prize.label === "1st place" ? "1st place" : "Winner takes"}
            value={formatMoney(prize.cents)}
            accent
          />
        ) : null}
        <SlideFact label="Players" value={`${taken}/${capacity}`} />
      </dl>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-2">
        <ButtonLink href={`/tournaments/${t.slug}`} variant="brand" size="lg" className="px-5">
          {t.state.kind === "open" ? "Grab a spot" : "View tournament"}
          <LuArrowRight data-icon="inline-end" aria-hidden />
        </ButtonLink>
        <Countdown to={t.startsAt} className="text-sm text-white/80" timeClassName="text-white" />
      </div>
    </div>
  )
}

function SlideFact({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-[0.7rem] font-semibold tracking-[0.1em] text-white/70 uppercase">{label}</dt>
      <dd className={accent ? "scoreboard text-4xl text-amber-300" : "scoreboard text-4xl"}>{value}</dd>
    </div>
  )
}

async function CommunityNumbers() {
  const stats = await getCommunityStats()
  const tiles = [
    { icon: LuUsers, value: String(stats.players), label: "Players" },
    { icon: LuCalendarClock, value: String(stats.upcoming), label: "Tournaments coming up" },
    { icon: LuTrophy, value: String(stats.played), label: "Tournaments played" },
    { icon: LuWallet, value: formatCompactMoney(stats.prizeCents), label: "Prize money won" },
  ]
  return (
    <dl className="grid grid-cols-2 gap-3">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="group flex flex-col-reverse gap-1 rounded-2xl border bg-card/80 p-4 backdrop-blur transition-colors hover:border-brand/40 sm:p-5"
        >
          <dt className="text-sm text-muted-foreground">{tile.label}</dt>
          <dd className="flex items-center justify-between gap-2">
            <span className="scoreboard text-4xl sm:text-5xl">{tile.value}</span>
            <tile.icon
              className="size-5 text-muted-foreground transition-colors group-hover:text-brand-ink"
              aria-hidden
            />
          </dd>
        </div>
      ))}
    </dl>
  )
}

async function Upcoming() {
  const [{ upcoming, spotlight }, timezone] = await Promise.all([getHomeTournaments(), getAppTimezone()])
  if (!upcoming.length) {
    return (
      <p className="mt-6 rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        {spotlight.length
          ? "That's everything on the calendar for now. New tournaments drop all the time."
          : "No tournaments on the calendar right now. New ones drop all the time."}
      </p>
    )
  }
  const lead = leadTournament(upcoming)!
  const rest = upcoming.filter((t) => t !== lead)
  return (
    <div className="mt-6 flex flex-col gap-4">
      <FeaturedTournamentCard tournament={lead} timezone={timezone} />
      {rest.length ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {rest.map((t) => (
            <TournamentCard key={t.id} tournament={t} timezone={timezone} />
          ))}
        </div>
      ) : null}
    </div>
  )
}

async function GameModes() {
  const modes = await getHomeModes()
  if (!modes.length) return null
  return (
    <ul className={cn("mt-6 grid gap-4 md:grid-cols-2", modes.length > 2 && "lg:grid-cols-3")}>
      {modes.map((mode) => (
        <ModeTile key={mode.slug} mode={mode} />
      ))}
    </ul>
  )
}

/** /tournaments narrowed to a mode, and a format in it. */
function modeHref(mode: string, format?: string) {
  const search = new URLSearchParams({ mode })
  if (format) search.set("format", format)
  return `/tournaments?${search}` as Route
}

/** A game mode on its own art: what's coming up in it, and a way in by format. */
function ModeTile({ mode }: { mode: HomeMode }) {
  const { palette } = artFor({ modeName: mode.name })
  const emblem = emblemFor(mode.name)
  return (
    <li
      className="group relative isolate flex min-h-72 lift flex-col justify-end overflow-hidden rounded-2xl bg-stage text-white has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50"
      style={{ "--glow": palette.vivid } as CSSProperties}
    >
      <GameArt
        modeName={mode.name}
        variant="cover"
        seed={`mode-${mode.slug}`}
        emblem={!emblem}
        className="-z-10 art-zoom"
      />
      {emblem ? (
        // The mode's emblem from the League client, big on the right like the client's mode select.
        <div
          aria-hidden
          className="absolute top-[-6%] right-[-12%] -z-10 aspect-square h-[72%] lg:top-1/2 lg:right-[2%] lg:h-[95%] lg:-translate-y-1/2"
        >
          <Image
            src={emblem}
            alt=""
            fill
            sizes="(min-width: 1024px) 300px, 240px"
            className="art-zoom object-contain opacity-90 drop-shadow-[0_0_48px_rgb(56_189_248/0.35)]"
          />
        </div>
      ) : null}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/45 to-black/0" />
      <div className="flex flex-col items-start gap-3 p-5 sm:p-6">
        <span className="chip-glass">
          {mode.upcoming ? (
            <>
              <span aria-hidden className="size-1.5 rounded-full bg-emerald-400" />
              {mode.upcoming} coming up
            </>
          ) : (
            "Nothing on the calendar yet"
          )}
        </span>
        <h3 className="headline text-4xl leading-[0.95] [text-shadow:0_2px_24px_rgb(0_0_0/0.5)] sm:text-5xl">
          {/* The whole tile opens the mode; the format chips sit above this link. */}
          <Link href={modeHref(mode.slug)} className="outline-none after:absolute after:inset-0 after:content-['']">
            {mode.name}
          </Link>
        </h3>
        {mode.description ? <p className="max-w-md text-sm text-pretty text-white/80">{mode.description}</p> : null}
        <ul aria-label={`${mode.name} formats`} className="relative z-10 flex flex-wrap gap-1.5 pt-1">
          {mode.formats.map((format) => (
            <li key={format.slug}>
              <Link
                href={modeHref(mode.slug, format.slug)}
                className="chip-glass transition-colors outline-none hover:bg-brand hover:text-brand-foreground focus-visible:bg-brand focus-visible:text-brand-foreground"
              >
                {format.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </li>
  )
}

async function TopPlayers() {
  const { players } = await listDirectoryPlayers({ sort: "wins", page: 1, pageSize: 10 })
  if (!players.length) {
    return (
      <p className="mt-6 rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        Nobody has played yet. The first winners show up here.
      </p>
    )
  }
  return (
    <Shelf label="Top players" className="mt-6">
      {players.map((p) => (
        <li key={p.handle} className="w-[72%] shrink-0 snap-start sm:w-[16rem] lg:w-[calc((100%-3rem)/4)]">
          <PlayerCardLink player={p.card} />
        </li>
      ))}
    </Shelf>
  )
}
