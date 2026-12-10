import type { Metadata } from "next"
import { Suspense } from "react"
import { LuPlus, LuTrophy } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { ListToolbar } from "@/components/list-toolbar"
import { TournamentTable } from "@/components/manage/tournaments/tournament-table"
import { PageHeader } from "@/components/page-header"
import { TableSkeleton } from "@/components/skeletons"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { manageHostPath } from "@/lib/hosts/paths"
import { formatLabel } from "@/lib/tournaments/labels"
import { canOnHost, requireManagedHost } from "@/server/authz"
import { getAppTimezone } from "@/server/queries/settings"
import { listHostTournaments, type ManagedTournamentView } from "@/server/queries/tournaments"

export const metadata: Metadata = { title: "Tournaments" }
// Everyone but the host's team (and admins) gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

const VIEWS = ["upcoming", "past", "all"] as const satisfies ManagedTournamentView[]

export default function HostTournamentsPage({ params, searchParams }: PageProps<"/manage/[host]/tournaments">) {
  return (
    <>
      <PageHeader
        title="Tournaments"
        description="Drafts, open registrations, live brackets and past results."
        actions={
          <Suspense>
            <NewTournamentButton params={params} />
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
            { value: "all", label: "All" },
          ]}
        />
      </Suspense>
      <Suspense fallback={<TableSkeleton rows={6} />}>
        <Tournaments params={params} searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function NewTournamentButton({ params }: { params: PageProps<"/manage/[host]/tournaments">["params"] }) {
  const { host } = await params
  if (!(await canOnHost(host, "list"))) return null
  return (
    <ButtonLink href={manageHostPath(host, "tournaments/new")}>
      <LuPlus data-icon="inline-start" aria-hidden /> New tournament
    </ButtonLink>
  )
}

async function Tournaments({
  params,
  searchParams,
}: {
  params: PageProps<"/manage/[host]/tournaments">["params"]
  searchParams: PageProps<"/manage/[host]/tournaments">["searchParams"]
}) {
  const [{ host: handle }, query] = await Promise.all([params, searchParams])
  const managed = await requireManagedHost(handle, "view")
  const view = VIEWS.find((v) => v === query.filter) ?? "upcoming"
  const q = typeof query.q === "string" ? query.q.trim().toLowerCase() : ""
  const [rows, timezone, canList] = await Promise.all([
    listHostTournaments(managed, view),
    getAppTimezone(),
    canOnHost(handle, "list"),
  ])
  const filtered = q ? rows.filter((r) => `${r.name} ${formatLabel(r)}`.toLowerCase().includes(q)) : rows

  if (!filtered.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LuTrophy />
          </EmptyMedia>
          <EmptyTitle>
            {q ? "No tournaments match" : view === "past" ? "No past tournaments yet" : "No upcoming tournaments"}
          </EmptyTitle>
          <EmptyDescription>
            {q ? "Try a different search." : canList ? "Create one and publish it when you're ready." : null}
          </EmptyDescription>
        </EmptyHeader>
        {!q && canList ? (
          <EmptyContent>
            <NewTournamentButton params={params} />
          </EmptyContent>
        ) : null}
      </Empty>
    )
  }
  return <TournamentTable rows={filtered} timezone={timezone} />
}
