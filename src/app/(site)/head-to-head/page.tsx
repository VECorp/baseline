import type { Metadata, Route } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { HeadToHeadHeader } from "@/components/player/head-to-head-header"
import { HeadToHeadPicker } from "@/components/player/head-to-head-picker"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { Skeleton } from "@/components/ui/skeleton"
import type { PlayerCardData } from "@/lib/players/card"
import { pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"
import { listRivalries, type PlayerRef, type Rivalry } from "@/server/queries/player-history"
import { getPublicPlayer, listPlayerOptions, type PlayerOption } from "@/server/queries/players"

export const metadata: Metadata = {
  title: "Head to Head",
  description: "Pick any two players in the league and compare their numbers and the matches they played.",
}

export default function HeadToHeadIndexPage({ searchParams }: PageProps<"/head-to-head">) {
  return (
    <>
      <Suspense fallback={<Skeleton className="h-[22rem] rounded-none border-b sm:h-[24rem]" />}>
        <Chooser searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<RivalriesSkeleton />}>
        <Rivalries />
      </Suspense>
    </>
  )
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

async function load(handle: string | undefined): Promise<PlayerCardData | null> {
  if (!handle) return null
  return (await getPublicPlayer(handle))?.card ?? null
}

const option = (card: PlayerCardData | null): PlayerOption | null =>
  card && { handle: card.handle, fullName: card.fullName, nickname: card.nickname, photoUrl: card.photoUrl }

/** The H2H header with empty slots; a player chosen in one box is held in the URL until the other is picked. */
async function Chooser({ searchParams }: { searchParams: PageProps<"/head-to-head">["searchParams"] }) {
  const query = await searchParams
  const [a, b, suggestions] = await Promise.all([load(one(query.a)), load(one(query.b)), listPlayerOptions()])
  if (a && b && a.handle !== b.handle) redirect(`/players/${a.handle}/vs/${b.handle}` as Route)
  return (
    <HeadToHeadHeader
      title="Head to Head"
      players={[a, b]}
      record={null}
      summary="Pick two players to compare their numbers and every match they've played against each other."
      picker={
        // Not keyed on the picks: the URL catches up after each pick, and a remount
        // would wipe what the visitor is already typing in the other box.
        <HeadToHeadPicker suggestions={suggestions} first={option(a)} second={option(b)} />
      }
    />
  )
}

function RivalriesSkeleton() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Skeleton className="h-6 w-32" />
      <Skeleton className="mt-4 h-64 rounded-lg" />
    </div>
  )
}

function RivalryPlayer({ player, side, leads }: { player: PlayerRef; side: "left" | "right"; leads: boolean }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-3", side === "right" && "flex-row-reverse text-right")}>
      <PlayerAvatar name={player.fullName} photoUrl={player.photoUrl} className="hidden size-9 sm:flex" />
      <span className={cn("line-clamp-2 text-sm leading-snug", leads ? "font-semibold" : "font-medium")}>
        {player.fullName}
      </span>
    </span>
  )
}

/** The matchups played most often, each opening its head-to-head. */
async function Rivalries() {
  const rivalries = await listRivalries()
  if (!rivalries.length) return null
  return (
    <section aria-labelledby="rivalries-heading" className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h2 id="rivalries-heading" className="text-lg font-semibold">
        Rivalries
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">The matchups played most often in the league.</p>
      <ul className="mt-4 divide-y overflow-hidden rounded-lg border bg-card">
        {rivalries.map((r) => (
          <li key={`${r.players[0].handle}/${r.players[1].handle}`}>
            <RivalryRow rivalry={r} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function RivalryRow({ rivalry: { players, wins, losses, matches } }: { rivalry: Rivalry }) {
  // Lead with whoever's ahead, so the record reads from the leader's side.
  const [a, b, w, l] = losses > wins ? [players[1], players[0], losses, wins] : [players[0], players[1], wins, losses]
  return (
    <Link
      href={`/players/${a.handle}/vs/${b.handle}` as Route}
      className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 sm:gap-6"
    >
      <RivalryPlayer player={a} side="left" leads={w > l} />
      <span className="flex flex-col items-center">
        <span className="text-base font-semibold tabular-nums">
          {w}-{l}
        </span>
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {pluralize(matches, "match", "matches")}
        </span>
      </span>
      <RivalryPlayer player={b} side="right" leads={false} />
    </Link>
  )
}
