import type { Metadata, Route } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { cache, Suspense } from "react"

import { PlayerCardLink } from "@/components/player-card/player-card-link"
import { winProbability } from "@/engine"
import { HeadToHeadHeader } from "@/components/player/head-to-head-header"
import { HeadToHeadPicker } from "@/components/player/head-to-head-picker"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDate, formatMoney, formatPoints, formatWinRate } from "@/lib/format"
import { formatRating } from "@/lib/rating/tiers"
import { winRate, type PlayerCardData } from "@/lib/players/card"
import { cn } from "@/lib/utils"
import { getHeadToHead, type MatchHistoryRow } from "@/server/queries/player-history"
import { COUNTED_RESULTS } from "@/server/queries/player-stats"
import { getPublicPlayer, listPlayerOptions, type PlayerOption } from "@/server/queries/players"
import { getPlayerRanks, type PlayerRank } from "@/server/queries/rankings"
import { getPlayerRatings, type PlayerRating } from "@/server/queries/ratings"
import { getAppTimezone } from "@/server/queries/settings"

const loadPlayer = cache((handle: string) => getPublicPlayer(handle))

export async function generateMetadata({ params }: PageProps<"/players/[handle]/vs/[other]">): Promise<Metadata> {
  const { handle, other } = await params
  const [a, b] = await Promise.all([loadPlayer(handle), loadPlayer(other)])
  if (!a || !b) return { title: "Head-to-head" }
  return { title: `${a.card.fullName} vs ${b.card.fullName}` }
}

export default function HeadToHeadPage({ params }: PageProps<"/players/[handle]/vs/[other]">) {
  return (
    <Suspense fallback={<HeadToHeadSkeleton />}>
      <HeadToHead params={params} />
    </Suspense>
  )
}

function HeadToHeadSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-[22rem] rounded-none border-b sm:h-[24rem]" />
      <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-10 sm:px-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-96 rounded-lg" />
      </div>
    </div>
  )
}

const option = (card: PlayerCardData): PlayerOption => ({
  handle: card.handle,
  fullName: card.fullName,
  nickname: card.nickname,
  photoUrl: card.photoUrl,
})

const firstName = (card: PlayerCardData) => card.fullName.split(" ")[0]

async function HeadToHead({ params }: { params: PageProps<"/players/[handle]/vs/[other]">["params"] }) {
  const { handle, other } = await params
  if (handle.toLowerCase() === other.toLowerCase()) redirect(`/players/${handle}` as Route)
  const [a, b, timezone, suggestions] = await Promise.all([
    loadPlayer(handle),
    loadPlayer(other),
    getAppTimezone(),
    listPlayerOptions(),
  ])
  if (!a || !b) notFound()
  const [aFirst, bFirst] = [firstName(a.card), firstName(b.card)]
  const [h2h, ranks, ratings] = await Promise.all([
    getHeadToHead(a.userId, b.userId),
    getPlayerRanks([a.userId, b.userId]),
    getPlayerRatings([a.userId, b.userId]),
  ])
  const [aRating, bRating] = [ratings.get(a.userId) ?? null, ratings.get(b.userId) ?? null]
  // The rating's call on their next match: shown only once at least one of them has a rating from results.
  const chance = aRating && bRating && (aRating.matches || bRating.matches) ? winProbability(aRating, bRating) : null
  const prediction =
    chance === null
      ? null
      : `${chance >= 0.5 ? aFirst : bFirst} is favored next time: ${Math.round(Math.max(chance, 1 - chance) * 100)}% to win, by Baseline Rating.`
  const summary = !h2h.matches.length
    ? "They haven't played each other yet."
    : h2h.wins === h2h.losses
      ? h2h.wins
        ? `All square at ${h2h.wins}-${h2h.losses}.`
        : "No counted results yet (only walkovers)."
      : `${h2h.wins > h2h.losses ? aFirst : bFirst} leads ${Math.max(h2h.wins, h2h.losses)}-${Math.min(h2h.wins, h2h.losses)}.`

  return (
    <div>
      <HeadToHeadHeader
        title="Head-to-head"
        players={[a.card, b.card]}
        record={h2h}
        summary={prediction ? `${summary} ${prediction}` : summary}
        picker={
          <HeadToHeadPicker
            key={`${a.handle}/${b.handle}`}
            suggestions={suggestions}
            first={option(a.card)}
            second={option(b.card)}
          />
        }
      />

      <div className="mx-auto flex max-w-4xl flex-col gap-12 px-4 py-10 sm:px-6">
        <section aria-labelledby="compare-heading">
          <h2 id="compare-heading" className="text-lg font-semibold">
            Player comparison
          </h2>
          <Comparison
            cards={[a.card, b.card]}
            ranks={[ranks.get(a.userId), ranks.get(b.userId)]}
            ratings={[aRating, bRating]}
          />
        </section>

        <section aria-labelledby="h2h-matches-heading">
          <h2 id="h2h-matches-heading" className="text-lg font-semibold">
            Matches <span className="font-normal text-muted-foreground tabular-nums">{h2h.matches.length}</span>
          </h2>
          {h2h.matches.length ? (
            <>
              <BySurface matches={h2h.matches} names={[aFirst, bFirst]} />
              <Matches matches={h2h.matches} cards={[a.card, b.card]} timezone={timezone} />
            </>
          ) : (
            <p className="mt-3 rounded-lg border px-4 py-8 text-center text-sm text-muted-foreground">
              {aFirst} and {bFirst} haven&apos;t met in a Baseline tournament yet.{" "}
              <Link href="/tournaments" className="font-medium text-foreground underline underline-offset-4">
                See upcoming tournaments
              </Link>
            </p>
          )}
        </section>

        <section aria-labelledby="cards-heading">
          <h2 id="cards-heading" className="text-lg font-semibold">
            Player cards
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-6">
            <PlayerCardLink player={a.card} />
            <PlayerCardLink player={b.card} />
          </div>
        </section>
      </div>
    </div>
  )
}

type Row = {
  label: string
  values: [string, string]
  /** Which side's value is better (0 or 1), when the row compares numbers. */
  better?: 0 | 1 | null
}

/** Which side has the higher (or, with `lower`, the lower) number; null on a tie or a missing value. */
function leader(values: [number | null | undefined, number | null | undefined], lower = false): 0 | 1 | null {
  const [x, y] = values
  if (x == null || y == null || x === y) return null
  return x > y !== lower ? 0 : 1
}

/** The two players' details and numbers, value, label, value, like a pro tour's H2H bio. */
function Comparison({
  cards,
  ranks,
  ratings,
}: {
  cards: [PlayerCardData, PlayerCardData]
  ranks: [PlayerRank | undefined, PlayerRank | undefined]
  ratings: [PlayerRating | null, PlayerRating | null]
}) {
  const both = <T,>(pick: (card: PlayerCardData, i: 0 | 1) => T) => [pick(cards[0], 0), pick(cards[1], 1)] as [T, T]
  const rates = both((c) => winRate(c.stats))
  const rows: Row[] = [
    {
      label: "Ranking",
      values: both((_, i) => (ranks[i] ? `No. ${ranks[i].rank}` : "Unranked")),
      better: leader([ranks[0]?.rank, ranks[1]?.rank], true),
    },
    {
      label: "Ranking points",
      values: both((_, i) => (ranks[i] ? formatPoints(ranks[i].points) : "-")),
      better: leader([ranks[0]?.points, ranks[1]?.points]),
    },
    {
      label: "Baseline Rating",
      values: both((_, i) => {
        const r = ratings[i]
        return r ? `${formatRating(r.rating)}${r.provisional ? " (P)" : ""}` : "-"
      }),
      better: leader([ratings[0]?.rating, ratings[1]?.rating]),
    },
    { label: "Level", values: both((_, i) => ratings[i]?.tier.name ?? "-") },
    { label: "NTRP rating", values: both((c) => c.game?.rank ?? "-") },
    { label: "Age", values: both((c) => String(c.age)) },
    { label: "Plays", values: both((c) => c.game?.role ?? "-") },
    { label: "Backhand", values: both((c) => c.game?.backhand ?? "-") },
    { label: "Playing since", values: both((c) => String(c.game?.debutYear ?? "-")) },
    { label: "Hometown", values: both((c) => c.hometown ?? "-") },
    {
      label: "Career W-L",
      values: both((c) => `${c.stats.wins}-${c.stats.losses}`),
      better: leader(both((c) => c.stats.wins)),
    },
    { label: "Win %", values: both((c) => formatWinRate(winRate(c.stats))), better: leader(rates) },
    { label: "Titles", values: both((c) => String(c.stats.titles)), better: leader(both((c) => c.stats.titles)) },
    {
      label: "Tournaments",
      values: both((c) => String(c.stats.tournaments)),
      better: leader(both((c) => c.stats.tournaments)),
    },
    {
      label: "Prize money",
      values: both((c) => formatMoney(c.stats.winningsCents)),
      better: leader(both((c) => c.stats.winningsCents)),
    },
  ]
  return (
    <div className="mt-4 overflow-hidden rounded-lg border bg-card">
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">
          {cards[0].fullName} and {cards[1].fullName} compared
        </caption>
        <thead className="border-b bg-muted/50">
          <tr>
            <th scope="col" className="truncate px-4 py-2.5 text-left font-semibold">
              <span className="sm:hidden">{firstName(cards[0])}</span>
              <span className="hidden sm:inline">{cards[0].fullName}</span>
            </th>
            <th scope="col" className="w-28 px-2 py-2.5 sm:w-40">
              <span className="sr-only">Stat</span>
            </th>
            <th scope="col" className="truncate px-4 py-2.5 text-right font-semibold">
              <span className="sm:hidden">{firstName(cards[1])}</span>
              <span className="hidden sm:inline">{cards[1].fullName}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={row.label}>
              <td className={cn("truncate px-4 py-3 tabular-nums", row.better === 0 && "font-semibold text-brand-ink")}>
                {row.values[0]}
              </td>
              <th scope="row" className="px-2 py-3 text-center text-xs font-normal text-muted-foreground">
                {row.label}
              </th>
              <td
                className={cn(
                  "truncate px-4 py-3 text-right tabular-nums",
                  row.better === 1 && "font-semibold text-brand-ink"
                )}
              >
                {row.values[1]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const counted = (m: MatchHistoryRow) => (COUNTED_RESULTS as readonly string[]).includes(m.resultType)

/** Their record against each other on each surface they've met on, from the first player's side. */
function BySurface({ matches, names }: { matches: MatchHistoryRow[]; names: [string, string] }) {
  const surfaces = new Map<string, { wins: number; losses: number }>()
  for (const m of matches) {
    if (!m.surface || !counted(m)) continue
    const record = surfaces.get(m.surface) ?? { wins: 0, losses: 0 }
    if (m.won) record.wins++
    else record.losses++
    surfaces.set(m.surface, record)
  }
  if (!surfaces.size) return null
  return (
    <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
      {[...surfaces].map(([surface, record]) => (
        <div key={surface} className="flex items-baseline gap-2">
          <dt className="text-muted-foreground">{surface}</dt>
          <dd className="font-semibold tabular-nums">
            <span className="sr-only">
              {names[0]} {record.wins}, {names[1]} {record.losses}
            </span>
            <span aria-hidden>
              {record.wins}-{record.losses}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  )
}

const ENDED = { walkover: "W/O", forfeit: "Forfeit", dq: "DQ", played: null } as const

/** Every match between them, newest first: when, where, on what, who won and the score from the winner's side. */
function Matches({
  matches,
  cards,
  timezone,
}: {
  matches: MatchHistoryRow[]
  cards: [PlayerCardData, PlayerCardData]
  timezone: string
}) {
  return (
    <div className="mt-4 overflow-hidden rounded-lg border bg-card">
      <table className="w-full text-sm">
        <caption className="sr-only">
          Matches between {cards[0].fullName} and {cards[1].fullName}
        </caption>
        <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">
              Date
            </th>
            <th scope="col" className="px-4 py-2.5 font-medium">
              Tournament
            </th>
            <th scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell">
              Surface
            </th>
            <th scope="col" className="px-4 py-2.5 font-medium">
              Winner
            </th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">
              Score
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {matches.map((m) => {
            const winner = m.won ? cards[0] : cards[1]
            // Scores come from the first player's side; show them from the winner's.
            const score = ENDED[m.resultType] ?? (m.won ? m.score : m.score?.split("-").reverse().join("-")) ?? "-"
            return (
              <tr key={m.matchId}>
                <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                  {formatDate(m.completedAt, timezone)}
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={`/tournaments/${m.tournamentSlug}` as Route}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {m.tournamentName}
                  </Link>
                  <span className="block text-xs text-muted-foreground tabular-nums sm:hidden">
                    {formatDate(m.completedAt, timezone)}
                    {m.surface ? ` · ${m.surface}` : ""}
                  </span>
                </td>
                <td className="hidden px-4 py-3 text-muted-foreground sm:table-cell">{m.surface ?? "-"}</td>
                <td className="px-4 py-3 whitespace-nowrap">{firstName(winner)}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{score}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
