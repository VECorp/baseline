import type { Route } from "next"
import Link from "next/link"
import type { ReactNode } from "react"

import { formatPlacement, formatPoints, formatWinRate, pluralize } from "@/lib/format"
import { winRate, yearsSince, type CardGame } from "@/lib/players/card"
import type { GameStats } from "@/server/queries/player-history"
import { RatingValue } from "@/components/rating/rating"
import { tierRange } from "@/lib/rating/tiers"
import type { PlayerRank } from "@/server/queries/rankings"
import type { PlayerRating } from "@/server/queries/ratings"

/**
 * A player's tennis as a pro tour's bio table: how they play on one side, their
 * career numbers on the other, each a label and its value on one line.
 */
export function GameStatsPanel({
  game,
  stats,
  rank,
  rating,
  thisYear,
}: {
  game: CardGame | null
  /** Null before their first tournament. */
  stats: GameStats | null
  /** Their place in the rankings, if they have ranking points. */
  rank: PlayerRank | undefined
  /** Their Baseline Rating (where their profile starts them, before they've played). */
  rating: PlayerRating | null
  thisYear: number
}) {
  const years = game ? yearsSince(game.debutYear, thisYear) : 0
  const profile: [string, ReactNode][] = [
    [
      "Baseline Rating",
      rating ? (
        <Link href={"/leaderboards?metric=rating" as Route} className="underline-offset-4 hover:underline">
          <RatingValue rating={rating.rating} provisional={rating.provisional} className="flex-row-reverse" />
        </Link>
      ) : (
        "-"
      ),
    ],
    ["Level", rating ? `${rating.tier.name} (${tierRange(rating.tier)})` : "-"],
    ["Rating accuracy", rating ? (rating.matches ? `${rating.reliability}%` : "Starting rating") : "-"],
    ["NTRP rating", game?.rank ?? "Unrated"],
    ["Plays", game?.role ?? "-"],
    ["Backhand", game?.backhand ?? "-"],
    ["Playing since", game ? `${game.debutYear} (${years === 0 ? "first year" : pluralize(years, "year")})` : "-"],
    [
      "Ranking",
      rank ? (
        <Link href={"/leaderboards" as Route} className="underline-offset-4 hover:underline">
          No. {rank.rank} · {formatPoints(rank.points)} pts
        </Link>
      ) : (
        "Unranked"
      ),
    ],
  ]
  const career: [string, ReactNode][] = stats
    ? [
        ["Record", `${stats.wins}-${stats.losses}`],
        ["Win %", formatWinRate(winRate(stats))],
        ["Tournaments", String(stats.tournaments)],
        ["Titles", String(stats.titles)],
        ["Best finish", stats.bestFinish ? formatPlacement(stats.bestFinish.placeFrom, stats.bestFinish.placeTo) : "-"],
        ["Streak", stats.streak ? `${stats.streak.length} ${stats.streak.won ? "won" : "lost"}` : "-"],
        ...(stats.gamesWon !== null && stats.gamesLost !== null
          ? [["Sets won-lost", `${stats.gamesWon}-${stats.gamesLost}`] as [string, ReactNode]]
          : []),
      ]
    : []
  return (
    <div className="grid overflow-hidden rounded-lg border bg-card sm:grid-cols-2 sm:divide-x">
      <Rows caption="Profile" rows={profile} />
      {stats ? (
        <Rows caption="Career" rows={career} />
      ) : (
        <p className="border-t px-4 py-3 text-sm text-muted-foreground sm:border-t-0">No tournaments yet.</p>
      )}
    </div>
  )
}

function Rows({ caption, rows }: { caption: string; rows: [string, ReactNode][] }) {
  return (
    <div className="border-t first:border-t-0 sm:border-t-0">
      <p className="border-b bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground">{caption}</p>
      <dl className="divide-y">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="truncate text-right font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
