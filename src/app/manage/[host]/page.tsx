import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { LuImage, LuPlus, LuTrophy } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { HostAvatar } from "@/components/hosts/host-avatar"
import { VerifiedMark } from "@/components/hosts/host-standing"
import { TournamentTable } from "@/components/manage/tournaments/tournament-table"
import { PageHeader } from "@/components/page-header"
import { CardGridSkeleton } from "@/components/skeletons"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { formatDate, pluralize } from "@/lib/format"
import { ROLE_WITH_ARTICLE } from "@/lib/hosts/input"
import { manageHostPath, manageTournamentPath } from "@/lib/hosts/paths"
import { STRIKE_KIND_LABEL, STRIKE_MONTHS, STRIKES_TO_PAUSE, strikeExpiresAt } from "@/lib/hosts/strikes"
import { canOnHost, requireManagedHost, roleAllows } from "@/server/authz"
import { manageMetadata } from "@/server/manage-metadata"
import { getHostProfile, getHostStats, listActiveStrikes, type HostStrike } from "@/server/queries/hosts"
import { getAppTimezone } from "@/server/queries/settings"
import { listHostTournaments } from "@/server/queries/tournaments"

// The workspace layout's title template doesn't reach a page in its own segment, so this page sets its title itself.
export async function generateMetadata({ params }: PageProps<"/manage/[host]">): Promise<Metadata> {
  const { host } = await params
  return manageMetadata(host, "Dashboard")
}
// Everyone but the host's team (and admins) gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

export default function HostDashboardPage({ params }: PageProps<"/manage/[host]">) {
  return (
    <Suspense fallback={<CardGridSkeleton count={3} itemClassName="h-28" />}>
      <Dashboard params={params} />
    </Suspense>
  )
}

async function Dashboard({ params }: { params: PageProps<"/manage/[host]">["params"] }) {
  const { host: handle } = await params
  const managed = await requireManagedHost(handle, "view")
  const [host, stats, upcoming, timezone, canList, strikes] = await Promise.all([
    getHostProfile(managed),
    getHostStats(managed),
    listHostTournaments(managed, "upcoming"),
    getAppTimezone(),
    canOnHost(handle, "list"),
    listActiveStrikes(managed),
  ])
  if (!host) return null
  const newTournament = canList ? (
    <ButtonLink href={manageHostPath(host.handle, "tournaments/new")}>
      <LuPlus data-icon="inline-start" aria-hidden /> New tournament
    </ButtonLink>
  ) : null
  const owner = roleAllows(managed.access, "own")
  const cards = [
    { label: "Upcoming & live", value: stats.upcoming, href: manageHostPath(host.handle, "tournaments") },
    { label: "Completed", value: stats.completed, href: manageHostPath(host.handle, "tournaments") },
    ...(host.official ? [] : [{ label: "Team", value: stats.team, href: manageHostPath(host.handle, "members") }]),
  ]

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <HostAvatar host={host} size="md" />
            <span className="min-w-0">
              {host.name}
              {host.verified ? <VerifiedMark className="ml-2 inline size-6 align-[-0.1em]" /> : null}
            </span>
          </span>
        }
        description={
          host.official
            ? "Baseline's own tournaments, run by its admins."
            : managed.access === "admin"
              ? "You're managing this host as a Baseline admin."
              : `You're ${ROLE_WITH_ARTICLE[managed.access]} on the team.`
        }
        actions={newTournament}
      />

      <div className="flex flex-col gap-6">
        <div className={`grid gap-3 ${cards.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          {cards.map((card) => (
            <Link
              key={card.label}
              href={card.href}
              className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Card className="transition-colors [--card-spacing:--spacing(5)] hover:bg-muted/40">
                <CardHeader>
                  <CardDescription>{card.label}</CardDescription>
                  <CardTitle className="font-sans text-4xl font-semibold tabular-nums">{card.value}</CardTitle>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>

        {strikes.length ? (
          <Strikes hostName={host.name} handle={host.handle} strikes={strikes} timezone={timezone} />
        ) : null}

        {owner && !host.official && (!host.avatarUrl || !host.bannerUrl) ? (
          <Link
            href={manageHostPath(host.handle, "settings")}
            className="flex items-center gap-3 rounded-xl border border-dashed p-4 text-sm transition-colors outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <LuImage className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span>
              <span className="font-medium">Finish your host page.</span>{" "}
              <span className="text-muted-foreground">
                Add {host.avatarUrl ? "a banner" : host.bannerUrl ? "an avatar" : "an avatar and a banner"} so players
                recognize you.
              </span>
            </span>
          </Link>
        ) : null}

        <section aria-labelledby="upcoming-heading" className="flex flex-col gap-3">
          <h2 id="upcoming-heading" className="section-title text-2xl">
            Upcoming & live
          </h2>
          {upcoming.length ? (
            <TournamentTable rows={upcoming.slice(0, 8)} timezone={timezone} />
          ) : (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <LuTrophy />
                </EmptyMedia>
                <EmptyTitle>Nothing on the calendar</EmptyTitle>
                <EmptyDescription>
                  {canList
                    ? "Create a tournament. It's saved as a draft until you publish it."
                    : "Upcoming tournaments show up here."}
                </EmptyDescription>
              </EmptyHeader>
              {newTournament ? <EmptyContent>{newTournament}</EmptyContent> : null}
            </Empty>
          )}
          {upcoming.length > 8 ? (
            <Link
              href={manageHostPath(host.handle, "tournaments")}
              className="self-end text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              All tournaments
            </Link>
          ) : null}
        </section>
      </div>
    </>
  )
}

/** The strikes that count against the host, and what another would mean. */
function Strikes({
  hostName,
  handle,
  strikes,
  timezone,
}: {
  hostName: string
  handle: string
  strikes: HostStrike[]
  timezone: string
}) {
  return (
    <section aria-labelledby="strikes-heading" className="flex flex-col gap-3">
      <h2 id="strikes-heading" className="section-title text-2xl">
        Strikes
      </h2>
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardDescription className="text-pretty">
            {pluralize(strikes.length, "strike")} {strikes.length === 1 ? "counts" : "count"} against {hostName}. Each
            counts for {STRIKE_MONTHS} months, and {STRIKES_TO_PAUSE} pause a host until Baseline reviews them. If one
            was a mistake, reply to the email it came with.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col divide-y" aria-label="Strikes">
            {strikes.map((strike) => (
              <li key={strike.id} className="py-3 text-sm first:pt-0 last:pb-0">
                <p className="font-medium">
                  {STRIKE_KIND_LABEL[strike.kind]} for{" "}
                  <Link
                    href={manageTournamentPath(handle, strike.tournament.id)}
                    className="underline-offset-4 hover:underline"
                  >
                    {strike.tournament.name}
                  </Link>
                </p>
                {strike.note ? <p className="mt-0.5">{strike.note}</p> : null}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatDate(strike.createdAt, timezone)} · Counts until{" "}
                  {formatDate(strikeExpiresAt(strike.createdAt), timezone)}
                </p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  )
}
