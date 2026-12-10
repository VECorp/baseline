import type { Metadata, Route } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { after } from "next/server"
import { cache, Suspense } from "react"
import { LuSwords } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { Achievements } from "@/components/player/profile/achievements"
import { GameStatsPanel } from "@/components/player/profile/game-stats"
import { MatchList } from "@/components/player/profile/match-list"
import { OpponentPicker } from "@/components/player/profile/opponent-picker"
import { OpponentList, TeammateList } from "@/components/player/profile/opponents"
import { PlayerHero } from "@/components/player/profile/player-hero"
import { TournamentHistory } from "@/components/player/profile/tournament-history"
import { ShareCardDialog } from "@/components/player/share-card-dialog"
import { SectionNav, type SectionNavItem } from "@/components/site/section-nav"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDate, formatPlacement, pluralize } from "@/lib/format"
import { BADGE_COUNT } from "@/lib/players/badges"
import { cardThemeStyle } from "@/lib/players/card-themes"
import {
  getMatchHistory,
  getGameStats,
  getOpponents,
  getTeammates,
  getTournamentHistory,
} from "@/server/queries/player-history"
import { getPublicPlayer } from "@/server/queries/players"
import { getPlayerRanks } from "@/server/queries/rankings"
import { getAppTimezone } from "@/server/queries/settings"
import { refreshRiotProfileIfStale } from "@/server/services/riot"

/** One lookup per request, shared by the metadata and the page. */
const loadPlayer = cache((handle: string) => getPublicPlayer(handle))

export async function generateMetadata({ params }: PageProps<"/players/[handle]">): Promise<Metadata> {
  const { handle } = await params
  const player = await loadPlayer(handle)
  if (!player) return { title: "Player not found" }
  const { card } = player
  const details = [card.game?.rank, card.game?.role].filter(Boolean).join(" ")
  return {
    title: card.nickname ? `${card.fullName} “${card.nickname}”` : card.fullName,
    description: `${card.fullName} on Baseline${details ? ` · ${details}` : ""} · ${card.stats.wins}-${card.stats.losses} record.`,
  }
}

export default function PlayerPage({ params, searchParams }: PageProps<"/players/[handle]">) {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <PlayerProfile params={params} searchParams={searchParams} />
    </Suspense>
  )
}

function ProfileSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-[25rem] rounded-none sm:h-[27rem]" />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    </div>
  )
}

const RECENT_MATCHES = 20

async function PlayerProfile({
  params,
  searchParams,
}: {
  params: PageProps<"/players/[handle]">["params"]
  searchParams: PageProps<"/players/[handle]">["searchParams"]
}) {
  const [{ handle }, query] = await Promise.all([params, searchParams])
  const [player, timezone] = await Promise.all([loadPlayer(handle), getAppTimezone()])
  if (!player) notFound()
  // Their rank and champions from Riot, fresh for the next visit if they're getting old.
  after(() => refreshRiotProfileIfStale(player.userId))
  const allMatches = query.matches === "all"
  const [gameStats, tournaments, matchHistory, opponents, teammates, ranks] = await Promise.all([
    getGameStats(player.userId),
    getTournamentHistory(player.userId),
    getMatchHistory(player.userId, allMatches ? undefined : RECENT_MATCHES),
    getOpponents(player.userId),
    getTeammates(player.userId),
    getPlayerRanks([player.userId]),
  ])
  const { card } = player
  const thisYear = new Date().getFullYear()
  const firstName = card.fullName.split(" ")[0]
  const best = gameStats?.bestFinish

  const sections: SectionNavItem[] = [
    { id: "game", label: "League of Legends" },
    ...(matchHistory.total ? [{ id: "matches", label: "Matches" }] : []),
    ...(tournaments.length ? [{ id: "tournaments", label: "Tournaments" }] : []),
    { id: "h2h", label: "Head-to-head" },
    ...(teammates.length ? [{ id: "teammates", label: "Teammates" }] : []),
    { id: "achievements", label: "Achievements" },
  ]

  return (
    <div style={cardThemeStyle(card.theme)}>
      <PlayerHero
        card={card}
        joined={formatDate(player.memberSince, timezone, { month: "short", year: "numeric" })}
        actions={
          <>
            <ShareCardDialog handle={player.handle} name={card.fullName} />
            <ButtonLink href={`/players/${player.handle}#h2h` as Route} variant="glass" size="lg" className="px-4">
              <LuSwords data-icon="inline-start" aria-hidden /> Compare
            </ButtonLink>
          </>
        }
      />
      <SectionNav label={`${firstName}'s profile`} items={sections} />

      <div className="mx-auto grid max-w-6xl items-start gap-10 px-4 py-8 sm:px-6 md:py-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-12">
          <section id="game" aria-labelledby="game-heading" className="scroll-mt-28">
            <h2 id="game-heading" className="section-title text-[1.75rem]">
              League of Legends
            </h2>
            <div className="mt-4">
              <GameStatsPanel game={card.game} stats={gameStats} rank={ranks.get(player.userId)} thisYear={thisYear} />
            </div>
          </section>

          {matchHistory.total ? (
            <section id="matches" aria-labelledby="matches-heading" className="scroll-mt-28">
              <h2 id="matches-heading" className="section-title text-[1.75rem]">
                Matches <span className="font-semibold text-muted-foreground">· {matchHistory.total}</span>
              </h2>
              <div className="mt-4 flex flex-col gap-2">
                <MatchList rows={matchHistory.rows} timezone={timezone} />
                {matchHistory.total > matchHistory.rows.length ? (
                  <Link
                    href={`/players/${player.handle}?matches=all#matches` as Route}
                    scroll={false}
                    className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    Show all {matchHistory.total} matches
                  </Link>
                ) : null}
              </div>
            </section>
          ) : null}

          {tournaments.length ? (
            <section id="tournaments" aria-labelledby="tournaments-heading" className="scroll-mt-28">
              <h2 id="tournaments-heading" className="section-title text-[1.75rem]">
                Tournaments <span className="font-semibold text-muted-foreground">· {tournaments.length}</span>
              </h2>
              <div className="mt-4">
                <TournamentHistory rows={tournaments} timezone={timezone} />
              </div>
            </section>
          ) : null}

          <section id="h2h" aria-labelledby="h2h-heading" className="flex scroll-mt-28 flex-col gap-4">
            <div>
              <h2 id="h2h-heading" className="section-title text-[1.75rem]">
                Head-to-head
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                See how {firstName} stacks up against any other player.
              </p>
            </div>
            <OpponentPicker
              handle={player.handle}
              suggestions={opponents.mostPlayed.map(({ handle, fullName, photoUrl }) => ({
                handle,
                fullName,
                photoUrl,
                nickname: null,
              }))}
            />
            {matchHistory.total ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <OpponentList
                  title="Most played"
                  rows={opponents.mostPlayed}
                  handle={player.handle}
                  empty="No opponents yet."
                />
                <OpponentList
                  title="Biggest rivals"
                  rows={opponents.rivals}
                  handle={player.handle}
                  empty="No rivalries yet. A rival is someone they've both beaten and lost to."
                />
              </div>
            ) : null}
          </section>

          {teammates.length ? (
            <section id="teammates" aria-labelledby="teammates-heading" className="scroll-mt-28">
              <h2 id="teammates-heading" className="section-title text-[1.75rem]">
                Top teammates
              </h2>
              <div className="mt-4">
                <TeammateList rows={teammates} />
              </div>
            </section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-10">
          <section aria-labelledby="about-heading" className="rounded-2xl border bg-card p-5">
            <h2 id="about-heading" className="font-display text-xl leading-none font-bold uppercase">
              About {firstName}
            </h2>
            {card.bio ? <p className="mt-3 text-sm text-pretty italic">&ldquo;{card.bio}&rdquo;</p> : null}
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Detail label="Age" value={String(card.age)} />
              {card.hometown ? <Detail label="Hometown" value={card.hometown} /> : null}
              <Detail
                label="First tournament"
                value={
                  card.platformDebut
                    ? formatDate(card.platformDebut, timezone, { month: "short", year: "numeric" })
                    : "Not yet"
                }
              />
              <Detail label="Best finish" value={best ? formatPlacement(best.placeFrom, best.placeTo) : "-"} />
            </dl>
          </section>
          <section id="achievements" aria-labelledby="achievements-heading" className="scroll-mt-28">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="achievements-heading" className="section-title text-[1.75rem]">
                Achievements
              </h2>
              <p className="text-sm text-muted-foreground tabular-nums">
                {card.badges.length}/{BADGE_COUNT}
              </p>
            </div>
            <Achievements earned={card.badges} className="mt-4" />
            <p className="mt-3 text-xs text-muted-foreground">
              {pluralize(card.badges.length, "badge")} earned. Badges unlock automatically from results.
            </p>
          </section>
        </aside>
      </div>
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium">{value}</dd>
    </div>
  )
}
