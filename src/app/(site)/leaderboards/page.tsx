import type { Metadata, Route } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { LuArrowDown, LuArrowUp, LuChevronDown } from "react-icons/lu"
import { z } from "zod"

import { PlayerAvatar } from "@/components/player/player-avatar"
import { RatingValue, TierLabel } from "@/components/rating/rating"
import { Hero } from "@/components/site/hero"
import { LinkTabs } from "@/components/site/link-tabs"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatMoney, formatPoints, formatWinRate } from "@/lib/format"
import type { CardTheme } from "@/lib/players/profile-input"
import { BEST_RESULTS, RANKING_WEEKS, ROUND_SHARES, WINNER_POINTS } from "@/lib/rankings"
import { formatRating, TIERS } from "@/lib/rating/tiers"
import { cn } from "@/lib/utils"
import {
  getLeaderboard,
  LEADERBOARD_METRICS,
  LEADERBOARD_PERIODS,
  minMatchesForWinRate,
  type LeaderboardMetric,
  type LeaderboardPeriod,
  type LeaderboardRow,
} from "@/server/queries/leaderboards"
import { getRankings, type RankingRow } from "@/server/queries/rankings"
import { getGame } from "@/server/queries/game"
import { getRatingBoard, type RatingBoardRow } from "@/server/queries/ratings"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = {
  title: "Leaderboards",
  description:
    "Tennis rankings and Baseline Ratings, plus the most wins, best win percentages, most titles and biggest winnings on Baseline.",
}

/** Ranking points come first (and are the default), then the Baseline Rating; the rest are stat boards. */
const BOARDS = ["points", "rating", ...LEADERBOARD_METRICS] as const
type Board = (typeof BOARDS)[number]

const querySchema = z.object({
  metric: z.enum(BOARDS).catch("points"),
  /** Rankings only: one of the game's formats, like 1v1. */
  format: z.string().max(40).optional().catch(undefined),
  /** Stat boards only: rankings always cover the last 52 weeks. */
  period: z.enum(LEADERBOARD_PERIODS).catch("all"),
})
type Query = z.infer<typeof querySchema>

const BOARD_LABELS: Record<Board, { tab: string; short: string; column: string }> = {
  points: { tab: "Rankings", short: "Rankings", column: "Points" },
  rating: { tab: "Baseline Rating", short: "Rating", column: "Rating" },
  wins: { tab: "Most wins", short: "Wins", column: "Wins" },
  win_rate: { tab: "Best win %", short: "Win %", column: "Win %" },
  titles: { tab: "Most titles", short: "Titles", column: "Titles" },
  winnings: { tab: "Most winnings", short: "Winnings", column: "Won" },
}
const PERIODS: Record<LeaderboardPeriod, string> = { all: "All time", year: "This year", month: "This month" }

function hrefFor(query: Query, change: Partial<Query>): Route {
  const next = { ...query, ...change }
  const search = new URLSearchParams()
  if (next.metric !== "points") search.set("metric", next.metric)
  if (next.metric === "points" && next.format) search.set("format", next.format)
  if (next.metric !== "points" && next.metric !== "rating" && next.period !== "all") search.set("period", next.period)
  const qs = search.toString()
  return (qs ? `/leaderboards?${qs}` : "/leaderboards") as Route
}

export default function LeaderboardsPage({ searchParams }: PageProps<"/leaderboards">) {
  return (
    <>
      <Hero size="sm" title="Leaderboards">
        <p className="max-w-xl text-pretty">
          The league ranking and Baseline Ratings, plus the best records, titles and winnings.
        </p>
      </Hero>
      <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8">
        <Suspense fallback={<BoardSkeleton />}>
          <Boards searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  )
}

function BoardSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-9 w-96 max-w-full" />
      <Skeleton className="h-9 w-80 max-w-full" />
      <Skeleton className="mt-3 h-96 w-full rounded-lg" />
    </div>
  )
}

async function Boards({ searchParams }: { searchParams: PageProps<"/leaderboards">["searchParams"] }) {
  const raw = await searchParams
  const query = querySchema.parse(
    Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]))
  )
  const tabs = (
    <LinkTabs
      label="Ranking"
      tabs={BOARDS.map((metric) => ({
        key: metric,
        href: hrefFor(query, { metric }),
        active: metric === query.metric,
        label: (
          <>
            <span className="sm:hidden">{BOARD_LABELS[metric].short}</span>
            <span className="hidden sm:inline">{BOARD_LABELS[metric].tab}</span>
          </>
        ),
      }))}
    />
  )

  if (query.metric === "points") {
    const { formats } = await getGame()
    const format = formats.find((f) => f.slug === query.format) ?? null
    const rows = await getRankings({ formatId: format?.id ?? null })
    return (
      <div className="flex flex-col gap-3">
        {tabs}
        {formats.length > 1 ? (
          <LinkTabs
            label="Format"
            tabs={[
              { key: "all", href: hrefFor(query, { format: undefined }), active: !format, label: "All formats" },
              ...formats.map((f) => ({
                key: f.slug,
                href: hrefFor(query, { format: f.slug }),
                active: f.id === format?.id,
                label: f.name,
              })),
            ]}
          />
        ) : null}
        <HowPointsWork />
        {rows.length ? (
          <>
            <RankingsTable rows={rows} />
          </>
        ) : (
          <Empty className="mt-2 border">
            <EmptyHeader>
              <EmptyTitle>No ranking points yet</EmptyTitle>
              <EmptyDescription>Points come from brackets finished in the last {RANKING_WEEKS} weeks.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    )
  }

  if (query.metric === "rating") {
    const rows = await getRatingBoard()
    return (
      <div className="flex flex-col gap-3">
        {tabs}
        <HowRatingWorks />
        {rows.length ? (
          <RatingTable rows={rows} />
        ) : (
          <Empty className="mt-2 border">
            <EmptyHeader>
              <EmptyTitle>No ratings yet</EmptyTitle>
              <EmptyDescription>Ratings appear once players have finished a match.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    )
  }

  const metric = query.metric
  const timeZone = await getAppTimezone()
  const rows = await getLeaderboard({ metric, period: query.period, timeZone })
  return (
    <div className="flex flex-col gap-3">
      {tabs}
      <LinkTabs
        label="Time period"
        tabs={LEADERBOARD_PERIODS.map((period) => ({
          key: period,
          href: hrefFor(query, { period }),
          active: period === query.period,
          label: PERIODS[period],
        }))}
      />

      {metric === "win_rate" ? (
        <p className="text-sm text-muted-foreground">
          Players need at least {minMatchesForWinRate(query.period)} matches to qualify.
        </p>
      ) : null}

      {rows.length ? (
        <>
          <div className="mt-2 overflow-hidden rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-16 pl-4">Rank</TableHead>
                  <TableHead>Player</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Record</TableHead>
                  <TableHead className="pr-4 text-right">{BOARD_LABELS[metric].column}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.userId}>
                    <TableCell className="pl-4">
                      <Rank rank={row.rank} />
                    </TableCell>
                    <TableCell>
                      <PlayerLink row={row} />
                    </TableCell>
                    <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                      {row.wins}-{row.losses}
                    </TableCell>
                    <TableCell className="pr-4 text-right font-semibold tabular-nums">
                      {formatValue(metric, row)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <Empty className="mt-2 border">
          <EmptyHeader>
            <EmptyTitle>Nobody here yet</EmptyTitle>
            <EmptyDescription>
              {query.period === "all"
                ? "Rankings appear as results come in."
                : `No results ${query.period === "year" ? "this year" : "this month"} yet. Try all time.`}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  )
}

function formatValue(metric: LeaderboardMetric, row: LeaderboardRow) {
  if (metric === "win_rate") return formatWinRate(row.value)
  if (metric === "winnings") return formatMoney(row.value)
  return String(row.value)
}

/** The rating in brief, with the levels a click away. */
function HowRatingWorks() {
  return (
    <div className="flex flex-col gap-2 text-sm text-muted-foreground">
      <p className="text-pretty">
        A rating from 1.00 to 16.00 built from every win and loss. It starts from your NTRP level and years playing, and
        gets more accurate with each match.
      </p>
      <details className="group rounded-lg border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 font-medium text-foreground [&::-webkit-details-marker]:hidden">
          How the rating works
          <LuChevronDown
            className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="grid gap-x-8 gap-y-4 border-t px-4 py-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2 text-pretty">
            <p>
              Beating a higher-rated player moves you up more than beating a lower-rated one, and losing to one costs
              less. Walkovers and forfeits don&apos;t count.
            </p>
            <p>
              New ratings move fast and are marked provisional for about five matches. Time away makes a rating a little
              less certain, so your first matches back count a bit more.
            </p>
          </div>
          <PointsTable
            caption="Levels"
            head={["Level", "Rating"]}
            rows={TIERS.map((t) => [
              t.name,
              t.below === null ? `${formatRating(t.min)}+` : `${formatRating(t.min)}-${formatRating(t.below - 0.01)}`,
            ])}
          />
        </div>
        <p className="border-t px-4 py-3 text-pretty">
          Tournaments can be set to a level: you can enter one at your level or above, never below it.
        </p>
      </details>
    </div>
  )
}

function RatingTable({ rows }: { rows: RatingBoardRow[] }) {
  return (
    <div className="mt-2 overflow-hidden rounded-lg border bg-card">
      <Table aria-label="Baseline Rating">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-16 pl-4">Rank</TableHead>
            <TableHead>Player</TableHead>
            <TableHead className="hidden sm:table-cell">Level</TableHead>
            <TableHead className="hidden text-right sm:table-cell">Record</TableHead>
            <TableHead className="pr-4 text-right">Rating</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.userId}>
              <TableCell className="pl-4">
                <Rank rank={row.rank} />
              </TableCell>
              <TableCell>
                <PlayerLink row={row} />
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                <TierLabel tier={row.tier} />
              </TableCell>
              <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                {row.wins}-{row.losses}
              </TableCell>
              <TableCell className="pr-4 text-right">
                <RatingValue rating={row.rating} provisional={row.provisional} className="flex-row-reverse" />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/** The ranking rules in brief, with the full points table a click away. */
function HowPointsWork() {
  // Smallest bracket first, each tier running up to the next one's size.
  const tiers = [...WINNER_POINTS].reverse().map((tier, i, all) => ({
    size: i < all.length - 1 ? `${tier.minEntries}-${all[i + 1].minEntries - 1}` : `${tier.minEntries}+`,
    points: tier.points,
  }))
  return (
    <div className="flex flex-col gap-2 text-sm text-muted-foreground">
      <p className="text-pretty">
        Points from brackets finished in the last {RANKING_WEEKS} weeks. Each player&apos;s best {BEST_RESULTS} results
        count, and bigger brackets are worth more.
      </p>
      <details className="group rounded-lg border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 font-medium text-foreground [&::-webkit-details-marker]:hidden">
          How points work
          <LuChevronDown
            className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="grid gap-x-8 gap-y-4 border-t px-4 py-4 sm:grid-cols-2">
          <PointsTable
            caption="What winning is worth"
            head={["Players or teams", "Points"]}
            rows={tiers.map((t) => [t.size, formatPoints(t.points)])}
          />
          <PointsTable
            caption="Share by finish"
            head={["Finish", "Share"]}
            rows={ROUND_SHARES.map((r) => [r.label, `${r.share * 100}%`])}
          />
        </div>
        <p className="border-t px-4 py-3 text-pretty">
          Teammates each get their team&apos;s points, the way doubles partners do. Players with the same points share a
          rank, listed by who needed fewer events. Arrows show the move since last week.
        </p>
      </details>
    </div>
  )
}

function PointsTable({ caption, head, rows }: { caption: string; head: [string, string]; rows: string[][] }) {
  return (
    <table className="w-full text-sm">
      <caption className="mb-1.5 text-left text-xs font-semibold text-foreground">{caption}</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">{head[0]}</th>
          <th scope="col">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label} className="border-b border-dashed last:border-b-0">
            <th scope="row" className="py-1 text-left font-normal">
              {label}
            </th>
            <td className="py-1 text-right font-medium text-foreground tabular-nums">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function RankingsTable({ rows }: { rows: RankingRow[] }) {
  return (
    <div className="mt-2 overflow-hidden rounded-lg border bg-card">
      <Table aria-label="Rankings">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-24 pl-4">Rank</TableHead>
            <TableHead>Player</TableHead>
            <TableHead className="hidden text-right sm:table-cell">Events</TableHead>
            <TableHead className="pr-4 text-right">Points</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.userId}>
              <TableCell className="pl-4">
                <span className="flex items-center gap-2.5">
                  <Rank rank={row.rank} />
                  <Move rank={row.rank} previousRank={row.previousRank} />
                </span>
              </TableCell>
              <TableCell>
                <PlayerLink row={row} />
              </TableCell>
              <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                {row.events}
              </TableCell>
              <TableCell className="pr-4 text-right font-semibold tabular-nums">{formatPoints(row.points)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/** The move since last week: up, down, unchanged or new to the ranking. */
function Move({ rank, previousRank }: { rank: number; previousRank: number | null }) {
  if (previousRank === null) {
    return <span className="text-xs font-medium text-brand-ink">New</span>
  }
  const change = previousRank - rank
  if (!change) {
    return (
      <span className="text-xs text-muted-foreground">
        -<span className="sr-only"> no change since last week</span>
      </span>
    )
  }
  const up = change > 0
  const Arrow = up ? LuArrowUp : LuArrowDown
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums",
        up ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
      )}
    >
      <Arrow className="size-3" aria-hidden />
      {Math.abs(change)}
      <span className="sr-only">{` ${up ? "up" : "down"} from ${previousRank} last week`}</span>
    </span>
  )
}

type BoardPlayer = {
  userId: string
  handle: string
  fullName: string
  photoUrl: string | null
  cardTheme: CardTheme
  rank: number
}

function PlayerLink({ row }: { row: BoardPlayer }) {
  return (
    <Link
      href={`/players/${row.handle}` as Route}
      className="flex min-w-0 items-center gap-3 font-medium underline-offset-4 hover:underline"
    >
      <PlayerAvatar name={row.fullName} photoUrl={row.photoUrl} className="size-9 shrink-0" />
      <span className="truncate">{row.fullName}</span>
    </Link>
  )
}

function Rank({ rank }: { rank: number }) {
  return <span className="font-semibold tabular-nums">{rank}</span>
}
