import type { Metadata, Route } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { LuChartNoAxesColumn, LuGift } from "react-icons/lu"
import { z } from "zod"

import { PlayerAvatar } from "@/components/player/player-avatar"
import { MarketCard } from "@/components/predictions/market-card"
import { RewardList } from "@/components/predictions/reward-list"
import { Hero } from "@/components/site/hero"
import { LinkTabs } from "@/components/site/link-tabs"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { MAX_MULTIPLIER, MAX_STAKE_PER_MATCH } from "@/engine/predictions"
import { formatDateTime } from "@/lib/format"
import type { LiveMatchView } from "@/lib/live/view"
import type { MyPickView, PointsView, RedemptionView } from "@/lib/predictions/view"
import { cn } from "@/lib/utils"
import { getMyPoints, getMyPredictions, getOpenMarkets, getPredictionLeaders } from "@/server/queries/predictions"
import { getActiveRewards, getMyRedemptions } from "@/server/queries/prediction-club"
import { getAppTimezone } from "@/server/queries/settings"
import { getCurrentUser, signInPath, type SessionUser } from "@/server/session"

export const metadata: Metadata = {
  title: "Predict",
  description: "Members pick who wins each match with points, climb the leaderboard and trade points for rewards.",
}

const TABS = { matches: "Matches", mine: "My picks", rewards: "Rewards", leaders: "Leaderboard" } as const
type Tab = keyof typeof TABS
const querySchema = z.object({ tab: z.enum(["matches", "mine", "rewards", "leaders"]).catch("matches") })

export default function PredictPage({ searchParams }: PageProps<"/predict">) {
  return (
    <>
      <Hero size="sm" title="Predict">
        <p className="max-w-xl text-pretty">
          Pick who wins with your points. The points on a match go into one pool, and the people who picked the winner
          split it. Trade what you win for merch and free entries.
        </p>
      </Hero>
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8">
        <Suspense fallback={<PredictSkeleton />}>
          <Predict searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  )
}

function PredictSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className="flex flex-col gap-4">
      <Skeleton className="h-20 rounded-lg" />
      <Skeleton className="h-9 w-72 max-w-full" />
      <Skeleton className="h-44 rounded-lg" />
      <Skeleton className="h-44 rounded-lg" />
    </div>
  )
}

async function Predict({ searchParams }: { searchParams: PageProps<"/predict">["searchParams"] }) {
  const raw = await searchParams
  const { tab } = querySchema.parse({ tab: Array.isArray(raw.tab) ? raw.tab[0] : raw.tab })
  const [viewer, timezone] = await Promise.all([getCurrentUser(), getAppTimezone()])
  const points = viewer ? await getMyPoints(viewer.id) : null
  const here = (tab === "matches" ? "/predict" : `/predict?tab=${tab}`) as Route

  return (
    <>
      {!points ? (
        <SignedOut href={signInPath(here)} />
      ) : points.member ? (
        <PointsStrip points={points} />
      ) : (
        <NotAMember />
      )}
      <LinkTabs
        label="Predictions"
        tabs={(Object.keys(TABS) as Tab[]).map((key) => ({
          key,
          href: (key === "matches" ? "/predict" : `/predict?tab=${key}`) as Route,
          active: key === tab,
          label: TABS[key],
        }))}
      />
      {tab === "matches" ? (
        <Matches viewer={viewer} balance={points?.balance ?? null} timezone={timezone} signInHref={signInPath(here)} />
      ) : tab === "mine" ? (
        viewer ? (
          <MyPicks userId={viewer.id} timezone={timezone} />
        ) : (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>Sign in to see your picks</EmptyTitle>
            </EmptyHeader>
          </Empty>
        )
      ) : tab === "rewards" ? (
        <Rewards viewer={viewer} points={points} />
      ) : (
        <Leaders viewerId={viewer?.id ?? null} />
      )}
      <HowItWorks />
    </>
  )
}

function PointsStrip({ points }: { points: PointsView }) {
  const stats = [
    { label: "Points", value: points.balance.toLocaleString() },
    { label: "In play", value: points.inPlay.toLocaleString() },
    {
      label: "Won or lost",
      value: `${points.net > 0 ? "+" : points.net < 0 ? "−" : ""}${Math.abs(points.net).toLocaleString()}`,
    },
  ]
  return (
    <dl className="grid grid-cols-3 divide-x rounded-lg border bg-card shadow-xs">
      {stats.map((s) => (
        <div key={s.label} className="flex flex-col gap-0.5 px-4 py-3">
          <dt className="text-xs text-muted-foreground">{s.label}</dt>
          <dd className="text-xl font-semibold tabular-nums">{s.value}</dd>
        </div>
      ))}
    </dl>
  )
}

function SignedOut({ href }: { href: Route }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 shadow-xs sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted-foreground">
        Predictions are for members. Sign in to see your points and picks.
      </p>
      <Link
        href={href}
        className="inline-flex h-11 shrink-0 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors outline-none hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        Sign in
      </Link>
    </div>
  )
}

function NotAMember() {
  return (
    <div className="rounded-lg border bg-card px-4 py-3 shadow-xs">
      <p className="text-sm font-medium">Predictions are for members</p>
      <p className="mt-0.5 text-sm text-muted-foreground">
        It&apos;s free. Ask an organizer to add you, and they&apos;ll give you points to start with.
      </p>
    </div>
  )
}

async function Rewards({ viewer, points }: { viewer: SessionUser | null; points: PointsView | null }) {
  const [rewards, requests] = await Promise.all([
    getActiveRewards(),
    viewer ? getMyRedemptions(viewer.id) : Promise.resolve([]),
  ])
  return (
    <div className="flex flex-col gap-6">
      {rewards.length ? (
        <RewardList rewards={rewards} balance={points?.member ? points.balance : null} />
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LuGift aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No rewards yet</EmptyTitle>
            <EmptyDescription>The organizers add merch and free entries here to trade points for.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {requests.length ? (
        <section aria-labelledby="my-rewards" className="flex flex-col gap-3">
          <h2 id="my-rewards" className="font-medium">
            Your rewards
          </h2>
          <ul className="flex flex-col divide-y rounded-lg border bg-card shadow-xs">
            {requests.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium">{r.rewardName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {r.cost.toLocaleString()} points{r.note ? ` · ${r.note}` : ""}
                  </span>
                </div>
                <span className={cn("shrink-0 text-xs", REDEMPTION[r.status].className)}>
                  {REDEMPTION[r.status].label}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

const REDEMPTION: Record<RedemptionView["status"], { label: string; className: string }> = {
  requested: { label: "Waiting for pickup", className: "text-muted-foreground" },
  fulfilled: { label: "Handed over", className: "text-green-700 dark:text-green-500" },
  canceled: { label: "Canceled, points back", className: "text-muted-foreground" },
}

function metaFor(match: LiveMatchView, timezone: string) {
  return [
    match.tournament.name,
    match.label,
    match.court,
    match.scheduledAt ? formatDateTime(new Date(match.scheduledAt), timezone) : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

async function Matches({
  viewer,
  balance,
  timezone,
  signInHref,
}: {
  viewer: SessionUser | null
  balance: number | null
  timezone: string
  signInHref: Route
}) {
  const markets = await getOpenMarkets(viewer)
  if (!markets.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LuChartNoAxesColumn aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No matches to predict right now</EmptyTitle>
          <EmptyDescription>
            A match opens for picks once both players are known, and closes when its first point is played.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <ul className="flex flex-col gap-3">
      {markets.map((market) => (
        <li key={market.match.id}>
          <MarketCard
            market={market}
            balance={balance}
            meta={metaFor(market.match, timezone)}
            signInHref={signInHref}
          />
        </li>
      ))}
    </ul>
  )
}

const STATUS: Record<MyPickView["status"], { label: string; className: string }> = {
  pending: { label: "Waiting", className: "text-muted-foreground" },
  won: { label: "Won", className: "text-green-700 dark:text-green-500" },
  lost: { label: "Lost", className: "text-red-700 dark:text-red-500" },
  refunded: { label: "Refunded", className: "text-muted-foreground" },
}

async function MyPicks({ userId, timezone }: { userId: string; timezone: string }) {
  const { picks } = await getMyPredictions(userId)
  if (!picks.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No picks yet</EmptyTitle>
          <EmptyDescription>
            Pick a winner on the Matches tab. Your picks and what they paid show up here.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <ul className="flex flex-col divide-y rounded-lg border bg-card shadow-xs">
      {picks.map((p) => {
        const opponent = p.side === null ? null : p.match.sides[p.side === 0 ? 1 : 0]?.name
        const result =
          p.status === "won"
            ? `+${(p.payout! - p.stake).toLocaleString()}`
            : p.status === "lost"
              ? `−${p.stake.toLocaleString()}`
              : p.status === "refunded"
                ? "0"
                : `${p.stake.toLocaleString()} in play`
        return (
          <li key={p.id} className="flex items-center gap-3 px-4 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-sm">
                <span className="font-medium">{p.pickedName}</span>
                {opponent ? <span className="text-muted-foreground"> to beat {opponent}</span> : null}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {p.stake.toLocaleString()} points · {metaFor(p.match, timezone)}
              </span>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              <span className="text-sm font-medium tabular-nums">{result}</span>
              <span className={cn("text-xs", STATUS[p.status].className)}>{STATUS[p.status].label}</span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

async function Leaders({ viewerId }: { viewerId: string | null }) {
  const year = new Date().getUTCFullYear()
  const rows = await getPredictionLeaders(year)
  if (!rows.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No decided picks yet this season</EmptyTitle>
          <EmptyDescription>The leaderboard ranks points won minus points lost once matches finish.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <div className="overflow-hidden rounded-lg border bg-card shadow-xs">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-12 text-right">#</TableHead>
            <TableHead>Name</TableHead>
            <TableHead className="text-right">Picks</TableHead>
            <TableHead className="hidden text-right sm:table-cell">Right</TableHead>
            <TableHead className="text-right">Points</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={r.userId} className={cn(r.userId === viewerId && "bg-muted/50")}>
              <TableCell className="text-right text-muted-foreground tabular-nums">{i + 1}</TableCell>
              <TableCell>
                <span className="flex min-w-0 items-center gap-2">
                  <PlayerAvatar name={r.name} photoUrl={r.photoUrl} className="size-6" />
                  {r.handle ? (
                    <Link href={`/players/${r.handle}` as Route} className="truncate font-medium hover:underline">
                      {r.name}
                    </Link>
                  ) : (
                    <span className="truncate font-medium">{r.name}</span>
                  )}
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">{r.picks}</TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">
                {Math.round((r.won / r.picks) * 100)}%
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {r.net > 0 ? "+" : r.net < 0 ? "−" : ""}
                {Math.abs(r.net).toLocaleString()}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function HowItWorks() {
  return (
    <section aria-labelledby="how-predict" className="flex flex-col gap-2 text-sm text-muted-foreground">
      <h2 id="how-predict" className="font-medium text-foreground">
        How it works
      </h2>
      <ul className="flex list-disc flex-col gap-1 pl-5">
        <li>
          Predictions are free and for members. Organizers add members and give out points; points can&apos;t be bought
          or cashed out.
        </li>
        <li>
          The percentage is how the crowd&apos;s points are split. A pick pays its share of the whole pool, up to{" "}
          {MAX_MULTIPLIER}x, and at most {MAX_STAKE_PER_MATCH} points can go on one match.
        </li>
        <li>Picks close at the first point. Players can&apos;t pick their own matches.</li>
        <li>Walkovers, canceled matches and matches where nobody picked the winner give everyone their points back.</li>
        <li>Trade points for rewards on the Rewards tab, and pick them up from an organizer.</li>
      </ul>
    </section>
  )
}
