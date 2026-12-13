import type { Metadata } from "next"
import { Suspense } from "react"
import { LuUsers } from "react-icons/lu"
import { z } from "zod"

import { ListPagination } from "@/components/list-pagination"
import { DirectoryFilters } from "@/components/players/directory-filters"
import { PlayerTable } from "@/components/players/player-table"
import { Hero } from "@/components/site/hero"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { pluralize } from "@/lib/format"
import {
  DIRECTORY_PAGE_SIZE,
  DIRECTORY_SORTS,
  listDirectoryPlayers,
  MIN_MATCHES_FOR_WIN_RATE,
} from "@/server/queries/directory"
import { getGame } from "@/server/queries/game"

export const metadata: Metadata = {
  title: "Players",
  description: "Browse everyone in the Baseline community: ratings, records, titles and player cards.",
}

const querySchema = z.object({
  q: z.string().trim().max(60).optional().catch(undefined),
  rank: z.uuid().optional().catch(undefined),
  role: z.string().trim().max(40).optional().catch(undefined),
  sort: z.enum(DIRECTORY_SORTS).catch("wins"),
  page: z.coerce.number().int().min(1).max(1000).catch(1),
})

export default function PlayersPage({ searchParams }: PageProps<"/players">) {
  return (
    <>
      <Hero size="sm" title="Players">
        <p className="max-w-xl text-pretty">Everyone in the league, with their rating, record and titles.</p>
      </Hero>
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8">
        <Suspense fallback={<Skeleton className="h-10 w-full rounded-lg lg:w-2/3" />}>
          <Filters />
        </Suspense>
        <Suspense fallback={<GridSkeleton />}>
          <Results searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  )
}

async function Filters() {
  const game = await getGame()
  return <DirectoryFilters ranks={game.skillLevels} roles={game.positions} />
}

function GridSkeleton() {
  return (
    <div className="divide-y rounded-lg border" role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
      ))}
    </div>
  )
}

async function Results({ searchParams }: { searchParams: PageProps<"/players">["searchParams"] }) {
  const raw = await searchParams
  const query = querySchema.parse(
    Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]))
  )
  const { players, total } = await listDirectoryPlayers({
    q: query.q,
    rank: query.rank,
    role: query.role,
    sort: query.sort,
    page: query.page,
  })

  if (!total) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LuUsers aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No players found</EmptyTitle>
          <EmptyDescription>Try a different name or fewer filters.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {pluralize(total, "player")}
        {query.sort === "win_rate" ? ` · players with ${MIN_MATCHES_FOR_WIN_RATE}+ matches are ranked first` : ""}
      </p>
      <PlayerTable players={players.map((p) => p.card)} />
      <ListPagination
        page={query.page}
        pageSize={DIRECTORY_PAGE_SIZE}
        total={total}
        basePath="/players"
        params={{
          q: query.q,
          rank: query.rank,
          role: query.role,
          sort: query.sort === "wins" ? undefined : query.sort,
        }}
      />
    </div>
  )
}
