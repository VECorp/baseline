import type { Metadata, Route } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { LuTrophy } from "react-icons/lu"

import { ListPagination } from "@/components/list-pagination"
import { FilterChip } from "@/components/site/filter-chip"
import { FilterChipRow } from "@/components/site/filter-chip-row"
import { Hero } from "@/components/site/hero"
import { LinkTabs } from "@/components/site/link-tabs"
import { TournamentList as TournamentRows } from "@/components/tournaments/tournament-list"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { getGame } from "@/server/queries/game"
import { getAppTimezone } from "@/server/queries/settings"
import {
  listPublicTournaments,
  PUBLIC_TOURNAMENTS_PAGE_SIZE,
  type PublicTournamentView,
} from "@/server/queries/tournaments"

export const metadata: Metadata = {
  title: "Tournaments",
  description: "Upcoming local tennis tournaments: singles and doubles on hard, clay and grass.",
}

export default function TournamentsPage({ searchParams }: PageProps<"/tournaments">) {
  return (
    <>
      <Hero size="sm" title="Tournaments">
        <p className="max-w-xl text-pretty">
          Local singles and doubles on hard, clay and grass. Sign up and you&apos;re in.
        </p>
      </Hero>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 md:py-8">
        <Suspense
          fallback={
            <div>
              <div className="mb-6 flex gap-2">
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="h-8 w-24 animate-pulse rounded-full bg-muted" />
                ))}
              </div>
              <div className="divide-y rounded-lg border">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="h-[6.5rem] animate-pulse bg-muted/40" />
                ))}
              </div>
            </div>
          }
        >
          <TournamentList searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  )
}

type Filters = { mode?: string; format?: string; view?: PublicTournamentView }

function href({ mode, format, view }: Filters) {
  const search = new URLSearchParams()
  if (mode) search.set("mode", mode)
  if (format) search.set("format", format)
  if (view === "past") search.set("view", "past")
  const qs = search.toString()
  return (qs ? `/tournaments?${qs}` : "/tournaments") as Route
}

async function TournamentList({ searchParams }: { searchParams: PageProps<"/tournaments">["searchParams"] }) {
  const params = await searchParams
  const view: PublicTournamentView = params.view === "past" ? "past" : "upcoming"
  const game = await getGame()
  // Filters are slugs of the court surface and format, e.g. ?mode=clay&format=doubles.
  const mode = game.modes.find((m) => m.slug === params.mode)
  // Only the formats the chosen mode is played in.
  const formats = mode ? game.formats.filter((f) => mode.formatIds.includes(f.id)) : game.formats
  const format = formats.find((f) => f.slug === params.format)
  const page = Math.max(1, Math.floor(Number(params.page)) || 1)
  const [{ tournaments, total }, timezone] = await Promise.all([
    listPublicTournaments({ view, modeId: mode?.id, formatId: format?.id, page }),
    getAppTimezone(),
  ])
  // A page past the end (e.g. after tournaments finished) goes back to the first.
  if (!tournaments.length && page > 1) redirect(href({ mode: mode?.slug, format: format?.slug, view }))
  const current = { mode: mode?.slug, format: format?.slug, view }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <FilterChipRow label="Filter by court surface" className="pb-1">
            <FilterChip href={href({ view })} active={!mode}>
              All surfaces
            </FilterChip>
            {game.modes.map((m) => (
              <FilterChip key={m.id} href={href({ mode: m.slug, view })} active={mode?.id === m.id}>
                {m.name}
              </FilterChip>
            ))}
          </FilterChipRow>
          <LinkTabs
            label="Upcoming or past"
            className="shrink-0 self-start sm:self-auto"
            tabs={(["upcoming", "past"] as const).map((v) => ({
              key: v,
              href: href({ ...current, view: v }),
              active: view === v,
              label: v === "upcoming" ? "Upcoming" : "Past",
            }))}
          />
        </div>
        {formats.length > 1 ? (
          <FilterChipRow label="Filter by format" className="pb-1">
            <FilterChip href={href({ ...current, format: undefined })} active={!format} scroll={false}>
              Any format
            </FilterChip>
            {formats.map((f) => (
              <FilterChip
                key={f.id}
                href={href({ ...current, format: f.slug })}
                active={format?.id === f.id}
                scroll={false}
              >
                {f.name}
              </FilterChip>
            ))}
          </FilterChipRow>
        ) : null}
        {mode?.description ? <p className="text-sm text-muted-foreground">{mode.description}</p> : null}
      </div>

      {tournaments.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LuTrophy />
            </EmptyMedia>
            <EmptyTitle>
              {mode || format
                ? `No ${view === "upcoming" ? "upcoming" : "past"} ${[mode?.name, format?.name].filter(Boolean).join(" ")} tournaments`
                : view === "upcoming"
                  ? "No tournaments on the calendar yet"
                  : "No past tournaments yet"}
            </EmptyTitle>
            <EmptyDescription>
              {view === "upcoming"
                ? "New tournaments are added all the time. Check back soon."
                : "Results will show up here after the first tournament."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <TournamentRows tournaments={tournaments} timezone={timezone} />
          <ListPagination
            page={page}
            pageSize={PUBLIC_TOURNAMENTS_PAGE_SIZE}
            total={total}
            basePath="/tournaments"
            params={{ mode: mode?.slug, format: format?.slug, view: view === "past" ? "past" : undefined }}
          />
        </>
      )}
    </div>
  )
}
