import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { LuArrowUpRight, LuCirclePause, LuFlag } from "react-icons/lu"

import { HostStandingActions } from "@/components/admin/hosts/host-standing-actions"
import { MoveTournamentButton } from "@/components/admin/hosts/move-tournament-button"
import { VoidStrikeButton } from "@/components/admin/hosts/void-strike-button"
import { ButtonLink } from "@/components/button-link"
import { HostAvatar } from "@/components/hosts/host-avatar"
import { HostStandingBadge, VerifiedMark } from "@/components/hosts/host-standing"
import { PageHeader } from "@/components/page-header"
import { FormSkeleton, HeaderSkeleton } from "@/components/skeletons"
import { TournamentStatusBadge } from "@/components/tournaments/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDate, formatDateTime, pluralize } from "@/lib/format"
import { ROLE_LABEL } from "@/lib/hosts/input"
import { manageHostPath, manageTournamentPath } from "@/lib/hosts/paths"
import { STRIKE_KIND_LABEL, STRIKE_MONTHS, STRIKES_TO_PAUSE, strikeCounts, strikeExpiresAt } from "@/lib/hosts/strikes"
import { cn } from "@/lib/utils"
import { getHostingSettings } from "@/server/queries/admin-settings"
import { getHostForAdmin, UPCOMING_SHOWN, type AdminHost } from "@/server/queries/admin-hosts"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "Host" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function AdminHostPage({ params }: PageProps<"/admin/hosts/[handle]">) {
  return (
    <Suspense
      fallback={
        <>
          <HeaderSkeleton />
          <FormSkeleton sections={3} />
        </>
      }
    >
      <AdminHostView params={params} />
    </Suspense>
  )
}

async function AdminHostView({ params }: { params: PageProps<"/admin/hosts/[handle]">["params"] }) {
  const { handle } = await params
  const [host, timezone, hosting] = await Promise.all([getHostForAdmin(handle), getAppTimezone(), getHostingSettings()])
  if (!host) notFound()
  const now = new Date()

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <PageHeader
        className="mb-1"
        back={{ href: "/admin/hosts", label: "Hosts" }}
        title={
          <span className="flex items-center gap-3">
            <HostAvatar host={host} size="md" />
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              {host.name}
              {host.verified ? <VerifiedMark className="size-6" /> : null}
              <HostStandingBadge status={host.status} />
            </span>
          </span>
        }
        description={
          <>
            {host.handle} · Created {formatDate(host.createdAt, timezone)}
            {host.createdBy ? ` by ${host.createdBy}` : ""}
          </>
        }
        actions={
          <ButtonLink href={manageHostPath(host.handle)} variant="outline">
            Open workspace <LuArrowUpRight data-icon="inline-end" aria-hidden />
          </ButtonLink>
        }
      />

      {host.openReports ? (
        <Alert>
          <LuFlag aria-hidden />
          <AlertTitle>
            {host.openReports === 1 ? "A player's report" : `${host.openReports} players' reports`} about its
            tournaments {host.openReports === 1 ? "is" : "are"} waiting
          </AlertTitle>
          <AlertDescription>
            <Link href="/admin/reports" className="underline underline-offset-4">
              Review {host.openReports === 1 ? "it" : "them"} in Reports
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}

      {host.official ? (
        <Card className="[--card-spacing:--spacing(5)]">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Baseline&apos;s own host</CardTitle>
            <CardDescription>
              Admins run its tournaments through their admin role, so it has no team. It&apos;s always verified and
              active, and it never gets strikes.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          <Standing host={host} timezone={timezone} hostingOpen={hosting.open} />
          <Strikes host={host} timezone={timezone} now={now} />
        </>
      )}

      <Tournaments host={host} timezone={timezone} />
      {host.official ? null : <Team host={host} />}
    </div>
  )
}

function Standing({ host, timezone, hostingOpen }: { host: AdminHost; timezone: string; hostingOpen: boolean }) {
  const since = host.statusChangedAt ? formatDate(host.statusChangedAt, timezone) : null
  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Standing</CardTitle>
        <CardDescription>
          {host.status === "active"
            ? host.verified
              ? "Active and verified: it can create and publish tournaments any time."
              : hostingOpen
                ? "Active. It isn't verified, but anyone can host while hosting is open."
                : "Active, but not verified: while hosting is invite-only, it can't create or publish new tournaments."
            : host.status === "paused"
              ? `Paused${since ? ` since ${since}` : ""}. ${host.statusReason ?? ""} Its tournaments keep running, but it can't create or publish new ones until you reinstate it.`
              : `Suspended${since ? ` since ${since}` : ""}. Its team can't open the workspace, and Baseline runs its tournaments.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {host.status === "suspended" && host.statusReason ? (
          <Alert variant="destructive">
            <LuCirclePause aria-hidden />
            <AlertTitle>Why it&apos;s suspended</AlertTitle>
            <AlertDescription>{host.statusReason}</AlertDescription>
          </Alert>
        ) : null}
        <HostStandingActions
          host={{ id: host.id, name: host.name, status: host.status, verified: host.verified }}
          activeStrikes={host.activeStrikes}
          hostingOpen={hostingOpen}
        />
      </CardContent>
    </Card>
  )
}

function Strikes({ host, timezone, now }: { host: AdminHost; timezone: string; now: Date }) {
  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Strikes</CardTitle>
        <CardDescription>
          {host.activeStrikes
            ? `${pluralize(host.activeStrikes, "strike")} ${host.activeStrikes === 1 ? "counts" : "count"} right now.`
            : "None count right now."}{" "}
          A strike counts for {STRIKE_MONTHS} months unless you void it, and {STRIKES_TO_PAUSE} that count pause the
          host until you review them.
        </CardDescription>
      </CardHeader>
      {host.strikes.length ? (
        <CardContent>
          <ul className="flex flex-col divide-y" aria-label="Strikes">
            {host.strikes.map((strike) => {
              const counts = strikeCounts(strike, now)
              return (
                <li
                  key={strike.id}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start"
                >
                  <div className={cn("min-w-0 flex-1", !counts && "text-muted-foreground")}>
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {STRIKE_KIND_LABEL[strike.kind]}
                      <span className="font-normal text-muted-foreground">
                        for{" "}
                        <Link
                          href={manageTournamentPath(host.handle, strike.tournament.id)}
                          className="underline-offset-4 hover:underline"
                        >
                          {strike.tournament.name}
                        </Link>
                      </span>
                      {strike.voidedAt ? (
                        <Badge variant="outline">Voided</Badge>
                      ) : !counts ? (
                        <Badge variant="outline">Expired</Badge>
                      ) : null}
                    </p>
                    {strike.note ? <p className="mt-1 text-sm">{strike.note}</p> : null}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDate(strike.createdAt, timezone)}
                      {strike.voidedAt
                        ? ` · Voided ${formatDate(strike.voidedAt, timezone)}${strike.voidedBy ? ` by ${strike.voidedBy}` : ""}${strike.voidNote ? `: ${strike.voidNote}` : ""}`
                        : counts
                          ? ` · Counts until ${formatDate(strikeExpiresAt(strike.createdAt), timezone)}`
                          : ""}
                    </p>
                  </div>
                  {counts ? (
                    <VoidStrikeButton
                      strikeId={strike.id}
                      hostName={host.name}
                      tournamentName={strike.tournament.name}
                    />
                  ) : null}
                </li>
              )
            })}
          </ul>
        </CardContent>
      ) : null}
    </Card>
  )
}

function Tournaments({ host, timezone }: { host: AdminHost; timezone: string }) {
  const movable = (status: string) => status === "draft" || status === "published" || status === "in_progress"
  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Tournaments</CardTitle>
        <CardDescription>
          {host.tournaments.length < host.tournamentCount.total ? (
            <>
              The next {Math.min(UPCOMING_SHOWN, host.tournamentCount.unfinished)} of {host.tournamentCount.unfinished}{" "}
              coming up, and the latest finished ones.{" "}
              <Link
                href={manageHostPath(host.handle, "tournaments")}
                className="underline underline-offset-4 hover:text-foreground"
              >
                All {host.tournamentCount.total} are in the workspace
              </Link>
              .{" "}
            </>
          ) : null}
          Ones that haven&apos;t finished can move to another host, which runs them from then on.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {host.tournaments.length ? (
          <ul className="flex flex-col divide-y" aria-label="Tournaments">
            {host.tournaments.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <Link
                    href={manageTournamentPath(host.handle, t.id)}
                    className="block truncate text-sm font-medium underline-offset-4 hover:underline"
                  >
                    {t.name}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">{formatDateTime(t.startsAt, timezone)}</p>
                </div>
                <TournamentStatusBadge status={t.status} started={t.started} />
                {movable(t.status) && !(host.official && t.entryFeeCents > 0) ? (
                  <MoveTournamentButton
                    tournament={{ id: t.id, name: t.name, paid: t.entryFeeCents > 0 }}
                    currentHost={{ id: host.id, name: host.name }}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No tournaments yet.</p>
        )}
      </CardContent>
    </Card>
  )
}

function Team({ host }: { host: AdminHost }) {
  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Team</CardTitle>
        <CardDescription>Owners edit the page and the team; co-hosts and scorekeepers help run events.</CardDescription>
      </CardHeader>
      <CardContent>
        {host.team.length ? (
          <ul className="flex flex-col divide-y" aria-label="Team">
            {host.team.map((member) => (
              <li key={member.userId} className="flex items-center gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                <Link
                  href={`/admin/users/${member.userId}`}
                  className="min-w-0 flex-1 truncate font-medium underline-offset-4 hover:underline"
                >
                  {member.name}
                </Link>
                <span className="text-muted-foreground">
                  {ROLE_LABEL[member.role]}
                  {member.acceptedAt ? "" : " (invited)"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nobody on the team.</p>
        )}
      </CardContent>
    </Card>
  )
}
