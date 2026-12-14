import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { LuBanknote, LuGitFork, LuUserPlus } from "react-icons/lu"

import { DivisionPanel } from "@/components/manage/bracket/division-panel"
import { AttentionQueue } from "@/components/manage/bracket/attention-queue"
import { GenerateBracketsButton } from "@/components/manage/bracket/generate-button"
import { Skeleton } from "@/components/ui/skeleton"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { formatDateTime, joinList, pluralize } from "@/lib/format"
import { manageTournamentPath } from "@/lib/hosts/paths"
import { requireHostTournament, roleAllows } from "@/server/authz"
import {
  getBracketAttention,
  getDivisionMoney,
  getManagedBrackets,
  listBracketActivity,
  listLateConfirmedPlayers,
} from "@/server/queries/brackets"
import { listPaymentsToConfirm } from "@/server/queries/manual-payments"
import { getTournamentMoney } from "@/server/queries/payments"
import { getAppTimezone } from "@/server/queries/settings"
import { getManagedTournament } from "@/server/queries/tournaments"

export const metadata: Metadata = { title: "Bracket" }
// Everyone but the host's team (and admins) gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

export default function BracketPage({ params }: PageProps<"/manage/[host]/tournaments/[id]/bracket">) {
  return (
    <Suspense fallback={<BracketSkeleton />}>
      <BracketAdmin params={params} />
    </Suspense>
  )
}

function BracketSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  )
}

async function BracketAdmin({ params }: { params: PageProps<"/manage/[host]/tournaments/[id]/bracket">["params"] }) {
  const { host, id } = await params
  const managed = await requireHostTournament(host, id, "score", "bracket")
  // Scorekeepers enter results; everything else here runs the tournament.
  const canRun = roleAllows(managed.access, "run")
  const [tournament, divisions, attention, activity, money, collected, timezone, late, toConfirm] = await Promise.all([
    getManagedTournament(managed),
    getManagedBrackets(managed),
    getBracketAttention(managed),
    listBracketActivity(managed),
    getDivisionMoney(managed),
    getTournamentMoney(managed),
    getAppTimezone(),
    listLateConfirmedPlayers(managed),
    // Entry fees are Baseline's to confirm.
    managed.access === "admin" ? listPaymentsToConfirm(managed.id) : [],
  ])
  if (!tournament) notFound()
  const sentPayments = toConfirm.filter((p) => p.sentAt).length
  const paymentsNotice = sentPayments ? (
    <Alert>
      <LuBanknote aria-hidden />
      <AlertTitle>{pluralize(sentPayments, "payment")} to confirm</AlertTitle>
      <AlertDescription>
        {sentPayments === 1 ? "A player says they've" : "Players say they've"} sent their entry fee by Zelle, Venmo,
        Cash App or PayPal. They join the brackets once you confirm it.{" "}
        <Link
          href={manageTournamentPath(managed.hostHandle, id, "registrations")}
          className="font-medium text-foreground underline underline-offset-4"
        >
          Confirm payments
        </Link>
      </AlertDescription>
    </Alert>
  ) : null

  const registrationsHref = manageTournamentPath(managed.hostHandle, id, "registrations")
  const anyResults = divisions.some((d) => d.status === "in_progress" || d.status === "completed")
  const canGenerate = canRun && (tournament.status === "published" || tournament.status === "in_progress")
  // One bracket per tournament.
  const division = divisions[0]

  if (!division) {
    return (
      <div className="flex flex-col gap-6">
        {paymentsNotice}
        {attention.length && canRun ? (
          <AttentionQueue items={attention} divisionId={null} registrationsHref={registrationsHref} />
        ) : null}
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LuGitFork aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No bracket yet</EmptyTitle>
            <EmptyDescription>
              {tournament.status === "draft"
                ? "Publish the tournament first. The bracket is built from confirmed registrations."
                : tournament.status === "canceled"
                  ? "This tournament was canceled."
                  : `The bracket is drafted automatically when registration closes (${formatDateTime(tournament.registrationDeadline, timezone)}).${canRun ? " You can also draft it now from the players confirmed so far." : ""}`}
            </EmptyDescription>
          </EmptyHeader>
          {canGenerate ? (
            <EmptyContent>
              <GenerateBracketsButton tournamentId={tournament.id} hasBrackets={false} />
            </EmptyContent>
          ) : null}
        </Empty>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {tournament.state.kind === "open" && !anyResults && canRun ? (
        <p className="text-sm text-muted-foreground">
          Registration is still open until {formatDateTime(tournament.registrationDeadline, timezone)}. Rebuild after it
          closes to include late sign-ups.
        </p>
      ) : null}
      {paymentsNotice}
      {late.length && canRun ? (
        <Alert className="border-amber-500/40 bg-amber-500/5">
          <LuUserPlus className="text-amber-600 dark:text-amber-500" aria-hidden />
          <AlertTitle>{pluralize(late.length, "player")} confirmed after the bracket was drafted</AlertTitle>
          <AlertDescription>
            {joinList(late.map((p) => p.fullName))} {late.length === 1 ? "isn't" : "aren't"} in the bracket yet.{" "}
            {anyResults
              ? "Results are in, so the bracket can't be rebuilt. Refund them from Registrations if they can't play."
              : "Rebuild the bracket to add them."}
          </AlertDescription>
        </Alert>
      ) : null}
      {attention.length && canRun ? (
        <AttentionQueue
          items={attention}
          divisionId={division.status === "completed" ? null : division.id}
          registrationsHref={registrationsHref}
        />
      ) : null}

      <DivisionPanel
        division={division}
        money={money[division.id]}
        rebuildAction={
          canGenerate && !anyResults ? <GenerateBracketsButton tournamentId={tournament.id} hasBrackets /> : null
        }
        collectedCents={tournament.entryFeeCents > 0 || collected.collectedCents > 0 ? collected.netCents : undefined}
        timezone={timezone}
        startsAt={tournament.startsAt.toISOString()}
        canRun={canRun}
      />

      {activity.length ? (
        <section aria-labelledby="activity-heading" className="rounded-xl border bg-card">
          <h2 id="activity-heading" className="border-b px-4 py-3 text-sm font-medium">
            Activity
          </h2>
          <ol className="divide-y text-sm">
            {activity.map((event) => (
              <li
                key={event.id}
                className="flex flex-col gap-0.5 px-4 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
              >
                <span>{event.summary}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {event.actorName ?? "Automatic"} · {formatDateTime(event.createdAt, timezone)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  )
}
