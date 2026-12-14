import type { Route } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { LiveNow } from "@/components/live/live-now"
import { getAllLiveMatches } from "@/server/queries/live-scores"
import { LuArrowRight } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { NewsCard } from "@/components/news/news-card"
import { SectionHeading } from "@/components/site/section-heading"
import { TournamentList } from "@/components/tournaments/tournament-list"
import { Skeleton } from "@/components/ui/skeleton"
import { formatCompactMoney, formatPoints } from "@/lib/format"
import { getCommunityStats, getHomeModes, getHomeTournaments } from "@/server/queries/home"
import { listNews } from "@/server/queries/news"
import { getRankings } from "@/server/queries/rankings"
import { getAppTimezone } from "@/server/queries/settings"

const STEPS = [
  {
    title: "Make your player card",
    body: "Add your photo, NTRP rating, hand and backhand. An admin approves new players before their first tournament.",
  },
  {
    title: "Sign up for a tournament",
    body: "Pick a surface and a format, solo or with a partner. Pay the entry fee by Zelle, Venmo, Cash App or PayPal.",
  },
  {
    title: "Play for prize money",
    body: "Brackets are seeded from ratings and results. Your record, ranking and titles update as you play.",
  },
]

export default function HomePage() {
  return (
    <>
      <Suspense fallback={null}>
        <LiveOnHome />
      </Suspense>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-8 sm:px-6 md:py-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Suspense fallback={<LeadSkeleton />}>
          <Lead />
        </Suspense>

        <section aria-labelledby="rankings-heading" className="min-w-0">
          <SectionHeading
            id="rankings-heading"
            title="Rankings"
            action={<ViewAll href="/leaderboards" label="Full ranking" />}
          />
          <Suspense fallback={<Skeleton className="mt-4 h-[32rem] rounded-lg" />}>
            <TopTen />
          </Suspense>
        </section>
      </div>

      <div className="border-t bg-muted/40">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 md:py-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section aria-labelledby="upcoming-heading" className="min-w-0">
            <SectionHeading
              id="upcoming-heading"
              title="Upcoming tournaments"
              action={<ViewAll href="/tournaments" label="All tournaments" />}
            />
            <Suspense fallback={<Skeleton className="mt-4 h-[32rem] rounded-lg" />}>
              <Upcoming />
            </Suspense>
          </section>
          <section aria-labelledby="league-heading" className="min-w-0">
            <SectionHeading id="league-heading" title="The league" />
            <Suspense fallback={<Skeleton className="mt-4 h-48 rounded-lg" />}>
              <CommunityNumbers />
            </Suspense>
          </section>
        </div>
      </div>

      <section aria-labelledby="surfaces-heading" className="border-t">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-12">
          <SectionHeading id="surfaces-heading" title="Surfaces" description="Every tournament is played in person." />
          <Suspense fallback={<Skeleton className="mt-6 h-40 rounded-lg" />}>
            <Surfaces />
          </Suspense>
        </div>
      </section>

      <section aria-labelledby="how-heading" className="border-t">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-12">
          <SectionHeading id="how-heading" title="How it works" />
          <ol className="mt-6 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="border-t pt-5">
                <span className="text-sm font-medium text-muted-foreground tabular-nums">{index + 1}</span>
                <h3 className="mt-1 text-lg font-semibold">{step.title}</h3>
                <p className="mt-1.5 text-sm text-pretty text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
          <ButtonLink href="/me/card" size="lg" className="mt-10 px-5">
            Make your player card
            <LuArrowRight data-icon="inline-end" aria-hidden />
          </ButtonLink>
        </div>
      </section>
    </>
  )
}

function LeadSkeleton() {
  return (
    <div className="min-w-0" role="status" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="mt-4 aspect-video rounded-lg" />
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-48 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
      </div>
    </div>
  )
}

/** The latest news leads the page, like a tour site's front page; until the first story, a short intro does. */
async function Lead() {
  const [stories, timezone] = await Promise.all([listNews(4), getAppTimezone()])
  const [lead, ...rest] = stories
  if (!lead) return <Intro />
  return (
    <section aria-labelledby="news-heading" className="min-w-0">
      <h1 className="sr-only">Baseline, a local tennis league</h1>
      <SectionHeading id="news-heading" title="Latest news" action={<ViewAll href="/news" label="All news" />} />
      <NewsCard story={lead} timezone={timezone} lead className="mt-4" />
      {rest.length ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-3">
          {rest.map((story) => (
            <li key={story.id} className="flex">
              <NewsCard story={story} timezone={timezone} className="w-full" />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function Intro() {
  return (
    <section
      aria-labelledby="intro-heading"
      className="flex min-w-0 flex-col justify-center rounded-lg border p-6 sm:p-10"
    >
      <h1 id="intro-heading" className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
        Local tennis tournaments, with real prize money.
      </h1>
      <p className="mt-4 max-w-xl text-base text-pretty text-muted-foreground sm:text-lg">
        Singles and doubles on hard, clay and grass, for every level from 2.5 to 5.0+.
      </p>
      <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
        <ButtonLink href="/tournaments" size="lg" className="px-4">
          See tournaments
        </ButtonLink>
        <ButtonLink href="/me/card" size="lg" variant="outline" className="px-4">
          Make your player card
        </ButtonLink>
      </div>
    </section>
  )
}

function ViewAll({ href, label }: { href: "/tournaments" | "/leaderboards" | "/news"; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    >
      {label} <LuArrowRight className="size-3.5" aria-hidden />
    </Link>
  )
}

async function CommunityNumbers() {
  const stats = await getCommunityStats()
  const items = [
    { value: String(stats.players), label: "Players" },
    { value: String(stats.upcoming), label: "Coming up" },
    { value: String(stats.played), label: "Played" },
    { value: formatCompactMoney(stats.prizeCents), label: "Prize money won" },
  ]
  return (
    <dl className="mt-4 grid grid-cols-2 overflow-hidden rounded-lg border bg-card">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={"flex flex-col-reverse gap-1 p-4 " + ["", "border-l", "border-t", "border-t border-l"][index]}
        >
          <dt className="text-sm text-muted-foreground">{item.label}</dt>
          <dd className="text-3xl font-semibold tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

async function Upcoming() {
  const [{ spotlight, upcoming: rest }, timezone] = await Promise.all([getHomeTournaments(), getAppTimezone()])
  // What admins featured (or the soonest few) leads, then the rest of the calendar.
  const upcoming = [...spotlight, ...rest]
  if (!upcoming.length) {
    return (
      <p className="mt-4 rounded-lg border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
        No tournaments on the calendar right now. New ones are added all the time.
      </p>
    )
  }
  return <TournamentList tournaments={upcoming.slice(0, 6)} timezone={timezone} className="mt-4" />
}

async function TopTen() {
  const rows = await getRankings({ formatId: null }, 10)
  if (!rows.length) {
    return (
      <p className="mt-4 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        Rankings start after the first finished tournament.
      </p>
    )
  }
  return (
    <div className="mt-4 overflow-hidden rounded-lg border bg-card">
      <table className="w-full text-sm">
        <caption className="sr-only">Top 10 in the rankings</caption>
        <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-12 py-2.5 pl-4 font-medium">
              Rank
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Player
            </th>
            <th scope="col" className="py-2.5 pr-4 text-right font-medium">
              Points
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={row.userId}>
              <td className="py-2.5 pl-4 font-semibold tabular-nums">{row.rank}</td>
              <td className="max-w-0 px-3 py-2.5">
                <Link
                  href={`/players/${row.handle}` as Route}
                  className="block truncate font-medium underline-offset-4 hover:underline"
                >
                  {row.fullName}
                </Link>
              </td>
              <td className="py-2.5 pr-4 text-right font-semibold tabular-nums">{formatPoints(row.points)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** /tournaments narrowed to a surface, and a format on it. */
function surfaceHref(mode: string, format?: string) {
  const search = new URLSearchParams({ mode })
  if (format) search.set("format", format)
  return `/tournaments?${search}` as Route
}

async function Surfaces() {
  const modes = await getHomeModes()
  if (!modes.length) return null
  return (
    <ul className="mt-6 grid overflow-hidden rounded-lg border max-md:divide-y md:grid-cols-3 md:divide-x">
      {modes.map((mode) => (
        <li key={mode.slug} className="flex flex-col gap-2 p-5">
          <h3 className="text-lg font-semibold">
            <Link href={surfaceHref(mode.slug)} className="underline-offset-4 hover:underline">
              {mode.name}
            </Link>
          </h3>
          {mode.description ? <p className="text-sm text-pretty text-muted-foreground">{mode.description}</p> : null}
          <p className="text-sm">{mode.upcoming ? `${mode.upcoming} coming up` : "Nothing on the calendar yet"}</p>
          <ul aria-label={`${mode.name} formats`} className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm">
            {mode.formats.map((format) => (
              <li key={format.slug}>
                <Link
                  href={surfaceHref(mode.slug, format.slug)}
                  className="font-medium text-brand-ink underline-offset-4 hover:underline"
                >
                  {format.name}
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}

/** Matches being scored right now, across every tournament (nothing shows when none are). */
async function LiveOnHome() {
  const live = await getAllLiveMatches()
  return <LiveNow query="" initial={live} showTournament className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 md:pt-10" />
}
