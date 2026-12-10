import { notFound } from "next/navigation"
import { Suspense } from "react"
import { LuCalendar, LuExternalLink, LuMapPin } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { PublishButton } from "@/components/manage/tournaments/publish-button"
import { TournamentTabs } from "@/components/manage/tournaments/tournament-tabs"
import { PageHeader } from "@/components/page-header"
import { HeaderSkeleton } from "@/components/skeletons"
import { FormatSwatch } from "@/components/tournaments/format-swatch"
import { TournamentStatusBadge } from "@/components/tournaments/status-badge"
import { formatDateTime } from "@/lib/format"
import { manageHostPath } from "@/lib/hosts/paths"
import { formatLabel } from "@/lib/tournaments/labels"
import { canOnTournament, requireManagedTournament, roleAllows } from "@/server/authz"
import { getAppTimezone } from "@/server/queries/settings"
import { getManagedTournament } from "@/server/queries/tournaments"

export default function TournamentWorkspaceLayout({
  children,
  params,
}: LayoutProps<"/manage/[host]/tournaments/[id]">) {
  return (
    <>
      <Suspense fallback={<HeaderSkeleton />}>
        <TournamentHeader params={params} />
      </Suspense>
      <div className="mt-6">{children}</div>
    </>
  )
}

async function TournamentHeader({ params }: { params: LayoutProps<"/manage/[host]/tournaments/[id]">["params"] }) {
  const { id } = await params
  // The page itself sends people to the right host's URL if this one is wrong (see requireHostTournament).
  const managed = await requireManagedTournament(id, "score")
  const [tournament, timezone, canList] = await Promise.all([
    getManagedTournament(managed),
    getAppTimezone(),
    canOnTournament(id, "list"),
  ])
  if (!tournament) notFound()
  const visible = tournament.status !== "draft"
  const canRun = roleAllows(managed.access, "run")
  // Publishing needs a host in good standing; taking it back to draft only needs to run it.
  const canPublish = (tournament.status === "draft" && canList) || (tournament.status === "published" && canRun)

  return (
    <>
      <PageHeader
        className="mb-4"
        back={{ href: manageHostPath(managed.hostHandle, "tournaments"), label: "Tournaments" }}
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            <FormatSwatch
              formatName={tournament.rules.formatName}
              modeName={tournament.rules.modeName ?? null}
              seed={tournament.slug}
            />
            {tournament.name}
            <TournamentStatusBadge status={tournament.status} started={tournament.state.kind !== "posted"} />
          </span>
        }
        description={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <span>{formatLabel(tournament.rules)}</span>
            <span className="flex items-center gap-1.5">
              <LuCalendar className="size-3.5" aria-hidden /> {formatDateTime(tournament.startsAt, timezone)}
            </span>
            <span className="flex items-center gap-1.5">
              <LuMapPin className="size-3.5" aria-hidden /> In person
            </span>
          </span>
        }
        actions={
          <>
            {visible ? (
              <ButtonLink href={`/tournaments/${tournament.slug}`} variant="outline">
                <LuExternalLink data-icon="inline-start" aria-hidden /> Public page
              </ButtonLink>
            ) : null}
            {canPublish ? (
              <PublishButton
                id={tournament.id}
                name={tournament.name}
                status={tournament.status as "draft" | "published"}
              />
            ) : null}
          </>
        }
      />
      <TournamentTabs handle={managed.hostHandle} id={tournament.id} canRun={canRun} />
    </>
  )
}
