import type { Metadata, Route } from "next"
import Image from "next/image"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { cache, Suspense } from "react"
import { LuChevronLeft } from "react-icons/lu"

import { GameArt } from "@/components/art/game-art"
import { PlayerCardLink } from "@/components/player-card/player-card-link"
import { initials } from "@/components/player/player-avatar"
import { MatchList } from "@/components/player/profile/match-list"
import { Skeleton } from "@/components/ui/skeleton"
import { formatPoints, formatWinRate } from "@/lib/format"
import { GAME_ART } from "@/lib/game/art"
import { winRate, type PlayerCardData } from "@/lib/players/card"
import { CARD_THEME_ART, cardThemeStyle } from "@/lib/players/card-themes"
import { cn } from "@/lib/utils"
import { getHeadToHead } from "@/server/queries/player-history"
import { getPublicPlayer } from "@/server/queries/players"
import { getPlayerRanks, type PlayerRank } from "@/server/queries/rankings"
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
      <Skeleton className="h-[22rem] rounded-none sm:h-[24rem]" />
      <div className="mx-auto grid max-w-4xl grid-cols-2 gap-6 px-4 py-8 sm:px-6">
        <Skeleton className="h-96 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    </div>
  )
}

/** Half of the versus screen's backdrop: one player's theme art, the halves meeting on a slant. */
function SideArt({ card, side }: { card: PlayerCardData; side: "left" | "right" }) {
  return (
    <div
      className={cn(
        "relative overflow-hidden",
        side === "left"
          ? "[clip-path:polygon(0_0,100%_0,88%_100%,0_100%)]"
          : // Pulled under the left half; 10.7% of its 112% width is where the left half's edge starts.
            "-ml-[12%] [clip-path:polygon(10.7%_0,100%_0,100%_100%,0_100%)]"
      )}
    >
      <GameArt
        variant="banner"
        seed={card.handle}
        emblem={false}
        style={{ palette: CARD_THEME_ART[card.theme], pattern: GAME_ART.pattern }}
      />
    </div>
  )
}

/** A player on the versus screen: photo in their ring, nickname, name and overall record. */
function SideInfo({ card }: { card: PlayerCardData }) {
  return (
    <div style={cardThemeStyle(card.theme)} className="flex min-w-0 flex-col items-center text-center">
      <span className="relative block size-20 shrink-0 sm:size-32">
        <span aria-hidden className="absolute inset-0 rounded-full [background:var(--pc-ring)]" />
        <span className="absolute inset-[3px] overflow-hidden rounded-full border-[3px] border-stage bg-black/50 sm:inset-[4px] sm:border-4">
          {card.photoUrl ? (
            <Image src={card.photoUrl} alt="" fill preload sizes="128px" className="object-cover object-[50%_22%]" />
          ) : (
            <span className="flex size-full items-center justify-center text-2xl font-bold text-white/85 sm:text-3xl">
              {initials(card.fullName)}
            </span>
          )}
        </span>
      </span>
      <p className="mt-3 max-w-full truncate text-[0.65rem] font-bold tracking-[0.12em] text-(--pc-accent) uppercase sm:text-xs">
        {card.nickname ? `“${card.nickname}”` : (card.game?.rank ?? "Baseline")}
      </p>
      <p className="max-w-full headline text-[1.35rem] leading-[0.95] text-white sm:text-5xl">{card.fullName}</p>
      <p className="mt-1 text-xs text-white/75 tabular-nums sm:text-sm">
        {card.stats.wins}-{card.stats.losses} overall
      </p>
    </div>
  )
}

async function HeadToHead({ params }: { params: PageProps<"/players/[handle]/vs/[other]">["params"] }) {
  const { handle, other } = await params
  if (handle.toLowerCase() === other.toLowerCase()) redirect(`/players/${handle}` as Route)
  const [a, b, timezone] = await Promise.all([loadPlayer(handle), loadPlayer(other), getAppTimezone()])
  if (!a || !b) notFound()
  const [h2h, ranks] = await Promise.all([getHeadToHead(a.userId, b.userId), getPlayerRanks([a.userId, b.userId])])
  const [aFirst, bFirst] = [a.card.fullName.split(" ")[0], b.card.fullName.split(" ")[0]]
  const summary = !h2h.matches.length
    ? "They haven't played each other yet."
    : h2h.wins === h2h.losses
      ? h2h.wins
        ? `All square at ${h2h.wins}-${h2h.losses}.`
        : "No counted results yet (only forfeits or walkovers)."
      : `${h2h.wins > h2h.losses ? aFirst : bFirst} leads ${Math.max(h2h.wins, h2h.losses)}-${Math.min(h2h.wins, h2h.losses)}.`

  return (
    <div>
      <section aria-labelledby="h2h-heading" className="relative isolate overflow-hidden bg-stage text-white">
        <div aria-hidden className="absolute inset-0 -z-10 grid grid-cols-2">
          <SideArt card={a.card} side="left" />
          <SideArt card={b.card} side="right" />
        </div>
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/40 to-black/15" />
        <div className="mx-auto max-w-5xl px-3 pt-5 pb-8 sm:px-6 sm:pt-7 sm:pb-10">
          <div className="flex justify-center">
            <Link
              href={`/players/${a.handle}` as Route}
              className="inline-flex items-center gap-1 rounded-full bg-black/40 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur transition-colors hover:bg-black/60 hover:text-white"
            >
              <LuChevronLeft className="size-3.5" aria-hidden /> {a.card.fullName}
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-8">
            <SideInfo card={a.card} />
            <div className="flex flex-col items-center">
              <h1
                id="h2h-heading"
                className="text-[0.65rem] font-bold tracking-[0.12em] text-white/80 uppercase sm:text-xs"
              >
                Head-to-head
              </h1>
              <p className="mt-1 scoreboard text-5xl whitespace-nowrap [text-shadow:0_4px_30px_rgb(0_0_0/0.6)] sm:text-8xl">
                {h2h.wins}
                <span className="mx-1 text-white/50 sm:mx-2">-</span>
                {h2h.losses}
              </p>
              <span
                aria-hidden
                className="mt-2 rounded-md bg-brand px-2 py-0.5 font-display text-base leading-none font-bold text-brand-foreground uppercase shadow-[0_8px_24px_-6px_var(--brand)] sm:text-lg"
              >
                VS
              </span>
            </div>
            <SideInfo card={b.card} />
          </div>
          <p className="mx-auto mt-6 max-w-sm text-center text-sm text-white/85">{summary}</p>
        </div>
      </section>

      <div className="mx-auto flex max-w-4xl flex-col gap-10 px-4 py-8 sm:px-6 md:py-10">
        <div className="grid grid-cols-2 gap-3 sm:gap-6">
          <PlayerCardLink player={a.card} />
          <PlayerCardLink player={b.card} />
        </div>

        <section aria-labelledby="tape-heading">
          <h2 id="tape-heading" className="section-title text-[1.75rem]">
            Tale of the tape
          </h2>
          <TaleOfTheTape
            names={[aFirst, bFirst]}
            cards={[a.card, b.card]}
            ranks={[ranks.get(a.userId), ranks.get(b.userId)]}
          />
        </section>

        {h2h.matches.length ? (
          <section aria-labelledby="h2h-matches-heading">
            <h2 id="h2h-matches-heading" className="section-title text-[1.75rem]">
              Matches <span className="font-semibold text-muted-foreground">· {h2h.matches.length}</span>
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Results from {aFirst}&apos;s side.</p>
            <div className="mt-4">
              <MatchList rows={h2h.matches} timezone={timezone} showOpponent={false} />
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}

/** The two players side by side: their rating and playing hand, ranking and numbers. */
function TaleOfTheTape({
  names,
  cards,
  ranks,
}: {
  names: [string, string]
  cards: [PlayerCardData, PlayerCardData]
  ranks: [PlayerRank | undefined, PlayerRank | undefined]
}) {
  const rows: { label: string; values: [string, string] }[] = [
    { label: "Rating", values: [cards[0].game?.rank ?? "-", cards[1].game?.rank ?? "-"] },
    { label: "Plays", values: [cards[0].game?.role ?? "-", cards[1].game?.role ?? "-"] },
    { label: "Backhand", values: [cards[0].game?.backhand ?? "-", cards[1].game?.backhand ?? "-"] },
    {
      label: "Playing since",
      values: [String(cards[0].game?.debutYear ?? "-"), String(cards[1].game?.debutYear ?? "-")],
    },
    {
      label: "Ranking",
      values: ranks.map((rank) => (rank ? `No. ${rank.rank} · ${formatPoints(rank.points)} pts` : "Unranked")) as [
        string,
        string,
      ],
    },
    {
      label: "Record",
      values: cards.map((c) => `${c.stats.wins}-${c.stats.losses}`) as [string, string],
    },
    { label: "Win %", values: cards.map((c) => formatWinRate(winRate(c.stats))) as [string, string] },
    { label: "Titles", values: cards.map((c) => String(c.stats.titles)) as [string, string] },
  ]
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border bg-card">
      <table className="w-full table-fixed text-sm">
        <thead className="sr-only">
          <tr>
            <th scope="col">{names[0]}</th>
            <th scope="col">Stat</th>
            <th scope="col">{names[1]}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={row.label}>
              <td className="truncate px-4 py-2.5 font-semibold tabular-nums">{row.values[0]}</td>
              <th
                scope="row"
                className="w-28 px-2 py-2.5 text-center text-[0.68rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase sm:w-36"
              >
                {row.label}
              </th>
              <td className="truncate px-4 py-2.5 text-right font-semibold tabular-nums">{row.values[1]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
