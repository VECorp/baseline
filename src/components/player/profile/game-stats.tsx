import type { Route } from "next"
import Link from "next/link"
import { LuChevronRight, LuCrown } from "react-icons/lu"
import { SiLeagueoflegends } from "react-icons/si"

import { GameArt } from "@/components/art/game-art"
import { CopyText } from "@/components/copy-value"
import { OpggLink } from "@/components/player/opgg-link"
import { RiotStrip } from "@/components/player/profile/riot-strip"
import { formatPlacement, formatPoints, formatWinRate, pluralize } from "@/lib/format"
import { winRate, yearsSince, type CardGame } from "@/lib/players/card"
import { formatRiotRank } from "@/lib/riot/ranks"
import type { GameStats } from "@/server/queries/player-history"
import type { PlayerRank } from "@/server/queries/rankings"

function StatsGrid({ stats }: { stats: GameStats }) {
  const items = [
    { label: "Record", value: `${stats.wins}-${stats.losses}` },
    { label: "Win %", value: formatWinRate(winRate(stats)) },
    { label: "Events", value: String(stats.tournaments) },
    { label: "Titles", value: String(stats.titles) },
    {
      label: "Best",
      value: stats.bestFinish ? formatPlacement(stats.bestFinish.placeFrom, stats.bestFinish.placeTo) : "-",
    },
    { label: "Streak", value: stats.streak ? `${stats.streak.won ? "W" : "L"}${stats.streak.length}` : "-" },
  ]
  return (
    <dl className="grid grid-cols-3 gap-y-4 border-t px-4 py-4 sm:grid-cols-6">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col-reverse gap-1">
          <dt className="text-[0.68rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            {item.label}
          </dt>
          <dd className="scoreboard text-[1.7rem]">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A player's League of Legends at a glance: rank, role and experience, their ranking and their numbers. */
export function GameStatsPanel({
  game,
  stats,
  rank,
  thisYear,
}: {
  game: CardGame | null
  /** Null before their first tournament. */
  stats: GameStats | null
  /** Their place in the rankings, if they have ranking points. */
  rank: PlayerRank | undefined
  thisYear: number
}) {
  const years = game ? yearsSince(game.debutYear, thisYear) : 0
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex items-center gap-3 p-4">
        <span className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-white ring-1 ring-white/10">
          <GameArt variant="swatch" emblem={false} />
          <SiLeagueoflegends className="relative size-5 drop-shadow-[0_1px_2px_rgb(0_0_0/0.6)]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-xl leading-none font-bold uppercase">
            {game?.riot?.solo
              ? formatRiotRank(game.riot.solo.tier, game.riot.solo.division)
              : (game?.rank ?? "Unranked")}
          </p>
          {game?.riotId ? (
            <CopyText
              value={game.riotId}
              label="Riot ID"
              copiedMessage="Riot ID copied"
              className="mt-1 max-w-full text-sm font-medium"
            />
          ) : null}
          {game?.riotId ? (
            <OpggLink riotId={game.riotId} platform={game.riot?.platform ?? null} className="mt-0.5 text-sm" />
          ) : null}
          {game ? (
            <p className="mt-0.5 text-sm text-pretty text-muted-foreground">
              {[game.role, years === 0 ? "First year playing" : `${pluralize(years, "year")} playing`]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}
        </div>
        {game ? (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">Since {game.debutYear}</span>
        ) : null}
      </div>
      {game?.riot ? <RiotStrip riot={game.riot} /> : null}
      {stats ? (
        <>
          <RankStrip rank={rank} />
          <StatsGrid stats={stats} />
          {stats.gamesWon !== null && stats.gamesLost !== null ? (
            <p className="border-t px-4 py-2.5 text-sm text-muted-foreground">
              {pluralize(stats.gamesWon, "game")} won · {stats.gamesLost} lost
            </p>
          ) : null}
        </>
      ) : (
        <p className="border-t px-4 py-3 text-sm text-muted-foreground">No tournaments yet.</p>
      )}
    </div>
  )
}

/** Where they stand in the rankings, linking to the full ranking. */
function RankStrip({ rank }: { rank: PlayerRank | undefined }) {
  if (!rank) return null
  return (
    <Link
      href={"/leaderboards" as Route}
      className="group flex items-center gap-2.5 border-t bg-gradient-to-r from-amber-400/10 to-transparent px-4 py-2.5 text-sm transition-colors hover:bg-muted/50"
    >
      <LuCrown className="size-4 shrink-0 text-amber-500" aria-hidden />
      <span className="min-w-0 truncate">
        <span className="font-semibold">No. {rank.rank}</span> in the rankings
      </span>
      <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">{formatPoints(rank.points)} pts</span>
      <LuChevronRight
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  )
}
