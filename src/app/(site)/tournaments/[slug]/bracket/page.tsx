import type { Metadata, Route } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { after } from "next/server"
import { cache, Suspense } from "react"
import { LuCalendar, LuChevronLeft, LuGitFork, LuMapPin } from "react-icons/lu"

import { BracketView } from "@/components/bracket/bracket-view"
import { MyMatches } from "@/components/bracket/my-matches"
import { LiveNow } from "@/components/live/live-now"
import { ScheduleList } from "@/components/bracket/schedule-list"
import { Standings } from "@/components/bracket/standings"
import { AutoRefresh } from "@/components/site/auto-refresh"
import { Hero, HeroTicker } from "@/components/site/hero"
import { StatusChip } from "@/components/tournaments/tournament-cover"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { scheduledMatches } from "@/lib/brackets/match-helpers"
import type { DivisionView } from "@/lib/brackets/view-model"
import { formatDateTime } from "@/lib/format"
import { getTournamentBrackets, getUserEntryIds } from "@/server/queries/brackets"
import { getTournamentLiveMatches } from "@/server/queries/live-scores"
import { getAppTimezone } from "@/server/queries/settings"
import { getTournamentBySlug } from "@/server/queries/tournaments"
import { autoGenerateIfDue } from "@/server/services/automation"
import { getCurrentUser } from "@/server/session"

const loadTournament = cache((slug: string) => getTournamentBySlug(slug))

export async function generateMetadata({ params }: PageProps<"/tournaments/[slug]/bracket">): Promise<Metadata> {
  const { slug } = await params
  const t = await loadTournament(slug)
  return { title: t ? `${t.name} bracket` : "Bracket" }
}

export default function BracketPage({ params }: PageProps<"/tournaments/[slug]/bracket">) {
  return (
    <Suspense fallback={<BracketSkeleton />}>
      <PublicBracket params={params} />
    </Suspense>
  )
}

function BracketSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-[12rem] rounded-none sm:h-[13.5rem]" />
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Skeleton className="h-96 w-full rounded-lg" />
      </div>
    </div>
  )
}

async function PublicBracket({ params }: { params: PageProps<"/tournaments/[slug]/bracket">["params"] }) {
  const { slug } = await params
  const t = await loadTournament(slug)
  if (!t || t.status === "draft") notFound()
  // Registration just closed and nobody has drafted the bracket yet: do it after this response.
  if (t.bracketsDue) after(() => autoGenerateIfDue(t.id))
  const [divisions, timezone, user, liveMatches] = await Promise.all([
    getTournamentBrackets(t.id),
    getAppTimezone(),
    getCurrentUser(),
    getTournamentLiveMatches(t.id),
  ])
  const myEntries = user ? await getUserEntryIds(t.id, user.id) : []
  const live = t.state.kind === "posted" || t.state.kind === "live"
  const inBracket = divisions.some((d) => myEntries.some((id) => id in d.entries))

  return (
    <>
      {/* Faster while matches are being scored, so the bracket keeps up with the scoreboards. */}
      {live ? <AutoRefresh seconds={liveMatches.length ? 10 : 30} /> : null}
      <Hero
        size="sm"
        kicker={
          <>
            <Link
              href={`/tournaments/${t.slug}` as Route}
              className="chip-glass transition-colors outline-none hover:bg-muted focus-visible:underline focus-visible:underline-offset-2"
            >
              <LuChevronLeft className="size-3.5" aria-hidden /> Overview
            </Link>
            <StatusChip state={t.state} />
          </>
        }
        title={t.name}
      >
        <HeroTicker
          items={[
            <span key="bracket" className="flex items-center gap-1.5 font-medium text-foreground">
              <LuGitFork className="size-3.5" aria-hidden /> Bracket
            </span>,
            <span key="when" className="flex items-center gap-1.5">
              <LuCalendar className="size-3.5" aria-hidden /> {formatDateTime(t.startsAt, timezone)}
            </span>,
            <span key="where" className="flex items-center gap-1.5">
              <LuMapPin className="size-3.5" aria-hidden /> In person
            </span>,
          ]}
        />
      </Hero>

      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 md:py-10">
        {!divisions.length ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LuGitFork aria-hidden />
              </EmptyMedia>
              <EmptyTitle>
                {t.status === "canceled" ? "This tournament was canceled" : "The bracket isn't posted yet"}
              </EmptyTitle>
              <EmptyDescription>
                {t.status === "canceled"
                  ? "Everyone who paid has been refunded."
                  : `Registration closes ${formatDateTime(t.registrationDeadline, timezone)}. The organizers post the bracket after that, and everyone registered gets an email.`}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <LiveNow query={`tournament=${t.id}`} initial={liveMatches} />
            {inBracket || scheduledMatches(divisions).length ? (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                {inBracket ? <MyMatches divisions={divisions} entryIds={myEntries} timezone={timezone} /> : null}
                <ScheduleList divisions={divisions} timezone={timezone} highlightEntryIds={new Set(myEntries)} />
              </div>
            ) : null}
            {/* One bracket per tournament. */}
            <DivisionBracket division={divisions[0]} myEntries={myEntries} timezone={timezone} />
            {live ? <p className="text-xs text-muted-foreground">Results update automatically.</p> : null}
          </>
        )}
      </div>
    </>
  )
}

function DivisionBracket({
  division,
  myEntries,
  timezone,
}: {
  division: DivisionView
  myEntries: string[]
  timezone: string
}) {
  return (
    <div className="flex flex-col gap-6">
      {division.status === "completed" && division.placements.length ? (
        <section aria-label={`${division.name} final standings`} className="max-w-xl">
          <h3 className="mb-2 text-sm font-medium">Final standings</h3>
          <Standings division={division} collapseAfter={4} />
        </section>
      ) : null}
      <BracketView division={division} timezone={timezone} highlightEntryIds={myEntries} />
    </div>
  )
}
