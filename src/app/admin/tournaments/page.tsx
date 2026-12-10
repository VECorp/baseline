import type { Metadata } from "next"
import { Suspense } from "react"
import { LuTrophy } from "react-icons/lu"

import { ListToolbar } from "@/components/list-toolbar"
import { PageHeader } from "@/components/page-header"
import { NewTournamentButton } from "@/components/admin/new-tournament-button"
import { TableSkeleton } from "@/components/skeletons"
import { TournamentTable } from "@/components/manage/tournaments/tournament-table"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { formatLabel } from "@/lib/tournaments/labels"
import { getAppTimezone } from "@/server/queries/settings"
import { listTournamentsForAdmin } from "@/server/queries/tournaments"

export const metadata: Metadata = { title: "Tournaments" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

const VIEWS = ["upcoming", "past", "featured", "all"] as const
type View = (typeof VIEWS)[number]

export default function AdminTournamentsPage({ searchParams }: PageProps<"/admin/tournaments">) {
  return (
    <>
      <PageHeader
        title="Tournaments"
        description="Every host's tournaments, each opening in its host's workspace. Star one to feature it on the home page."
        actions={
          <Suspense>
            <NewTournamentButton />
          </Suspense>
        }
      />
      <Suspense>
        <ListToolbar
          placeholder="Search tournaments"
          defaultFilter="upcoming"
          filters={[
            { value: "upcoming", label: "Upcoming & live" },
            { value: "past", label: "Past" },
            { value: "featured", label: "Featured" },
            { value: "all", label: "All" },
          ]}
        />
      </Suspense>
      <Suspense fallback={<TableSkeleton rows={6} />}>
        <TournamentsTable searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function TournamentsTable({ searchParams }: { searchParams: PageProps<"/admin/tournaments">["searchParams"] }) {
  const params = await searchParams
  const view: View = VIEWS.includes(params.filter as View) ? (params.filter as View) : "upcoming"
  const q = typeof params.q === "string" ? params.q.trim().toLowerCase() : ""
  const [rows, timezone] = await Promise.all([listTournamentsForAdmin(view), getAppTimezone()])
  const filtered = q ? rows.filter((r) => `${r.name} ${formatLabel(r)} ${r.host.name}`.toLowerCase().includes(q)) : rows

  if (filtered.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LuTrophy />
          </EmptyMedia>
          <EmptyTitle>
            {q
              ? "No tournaments match"
              : view === "past"
                ? "No past tournaments yet"
                : view === "featured"
                  ? "Nothing featured"
                  : "No upcoming tournaments"}
          </EmptyTitle>
          <EmptyDescription>
            {q
              ? "Try a different search."
              : view === "featured"
                ? "Star a published tournament to put it in the home page's carousel. Until you do, it shows the biggest upcoming ones."
                : "Create one and publish it when you're ready."}
          </EmptyDescription>
        </EmptyHeader>
        {!q && view !== "featured" ? (
          <EmptyContent>
            <NewTournamentButton />
          </EmptyContent>
        ) : null}
      </Empty>
    )
  }

  return <TournamentTable rows={filtered} timezone={timezone} showHost canFeature />
}
