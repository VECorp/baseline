import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense, type ReactNode } from "react"
import { LuGift } from "react-icons/lu"

import { LinkifiedText } from "@/components/linkified-text"
import { CardGridSkeleton } from "@/components/skeletons"
import { PayoutTable } from "@/components/tournaments/payout-table"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { formatDateTime, formatMoney, pluralize } from "@/lib/format"
import { seatCapacity, seatsTaken } from "@/lib/tournaments/registration-state"
import { cn } from "@/lib/utils"
import { requireHostTournament } from "@/server/authz"
import { getTournamentCut, getTournamentMoney } from "@/server/queries/payments"
import { getAppTimezone } from "@/server/queries/settings"
import { getManagedJoinDetails, getManagedTournament } from "@/server/queries/tournaments"

export const metadata: Metadata = { title: "Tournament" }
// Everyone but the host's team (and admins) gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

export default function TournamentOverviewPage({ params }: PageProps<"/manage/[host]/tournaments/[id]">) {
  return (
    <Suspense fallback={<CardGridSkeleton count={4} itemClassName="h-40" />}>
      <Overview params={params} />
    </Suspense>
  )
}

async function Overview({ params }: { params: PageProps<"/manage/[host]/tournaments/[id]">["params"] }) {
  const { host, id } = await params
  const managed = await requireHostTournament(host, id, "score")
  const [tournament, timezone, money, joinDetails, cut] = await Promise.all([
    getManagedTournament(managed),
    getAppTimezone(),
    getTournamentMoney(managed),
    getManagedJoinDetails(managed),
    getTournamentCut(managed),
  ])
  if (!tournament) notFound()
  const { rules, occupancy } = tournament
  const capacity = seatCapacity(tournament.maxEntries, rules.teamSize)
  const taken = seatsTaken(occupancy, rules.teamSize)
  const isTeams = rules.teamSize > 1
  const paid = tournament.entryFeeCents > 0 || money.collectedCents > 0

  const cards: ReactNode[] = [
    <Card key="registration" className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardDescription>Registration</CardDescription>
        <CardTitle className="font-sans text-4xl font-semibold tabular-nums">
          {taken} <span className="text-base font-normal text-muted-foreground">/ {capacity} players</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <Progress value={capacity ? (taken / capacity) * 100 : 0} aria-label="Spots filled" />
        {isTeams ? (
          <p className="text-muted-foreground">
            {pluralize(occupancy.teams, "pre-made team")} and {pluralize(occupancy.players, "solo player")} (teams of{" "}
            {rules.teamSize}, up to {tournament.maxEntries} teams)
          </p>
        ) : null}
        <p className="text-muted-foreground">Closes {formatDateTime(tournament.registrationDeadline, timezone)}</p>
      </CardContent>
    </Card>,
  ]
  if (paid) {
    cards.push(
      <Card key="fees" className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardDescription>Entry fees</CardDescription>
          <CardTitle className="font-sans text-4xl font-semibold tabular-nums">{formatMoney(money.netCents)}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          <p>
            {tournament.entryFeeCents ? `${formatMoney(tournament.entryFeeCents)} per player` : "Free entry"} ·{" "}
            {formatMoney(money.collectedCents)} collected
          </p>
          {money.refundedCents ? <p>{formatMoney(money.refundedCents)} refunded</p> : null}
          {money.offlineCents ? <p>{formatMoney(money.offlineCents)} paid offline</p> : null}
        </CardContent>
      </Card>
    )
  }
  if (cut) {
    // Hosting is free: what the fees leave after prizes is split in half. Hosts see theirs; admins see both.
    const isAdmin = managed.access === "admin"
    cards.push(
      <Card key="cut" className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardDescription>{isAdmin ? "Host and Baseline shares" : "Your share"}</CardDescription>
          <CardTitle className="font-sans text-4xl font-semibold tabular-nums">{formatMoney(cut.hostCents)}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          <p>
            Half of the {formatMoney(cut.leftoverCents)} left after {formatMoney(cut.prizesCents)} in prizes
          </p>
          {isAdmin ? (
            <p>
              Host {formatMoney(cut.hostCents)} · Baseline {formatMoney(cut.baselineCents)}
            </p>
          ) : null}
          {cut.fullField ? (
            <p>
              With a full field: {formatMoney(cut.fullField.hostCents)}
              {isAdmin ? ` to the host, ${formatMoney(cut.fullField.baselineCents)} to Baseline` : " for you"}
            </p>
          ) : null}
          <p>
            {cut.settled
              ? "Based on the final prizes. Baseline pays the host's share the same way it pays prizes."
              : "An estimate: it changes as players sign up and until the results are in."}
          </p>
        </CardContent>
      </Card>
    )
  }
  if (joinDetails) {
    cards.push(
      <Card key="join" className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">How players join</CardTitle>
          <CardDescription>Registered players see this on the tournament page and in their email.</CardDescription>
        </CardHeader>
        <CardContent>
          <LinkifiedText text={joinDetails} className="text-sm" />
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {cards.map((card, i) => (
        // An odd card out fills the row.
        <div key={i} className={cn("grid", cards.length % 2 === 1 && i === cards.length - 1 && "md:col-span-2")}>
          {card}
        </div>
      ))}

      <Card className="[--card-spacing:--spacing(5)] md:col-span-2">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Prizes</CardTitle>
          <CardDescription>
            {tournament.payoutKind === "percent"
              ? "Share of the entry fees collected, per division."
              : "Fixed prize per place, per division."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <PayoutTable
            kind={tournament.payoutKind}
            places={tournament.payoutPlaces}
            poolCents={money.netCents}
            poolLabel={`Estimated from ${formatMoney(money.netCents)} collected so far.`}
          />
          {tournament.prizeNote ? (
            <p className="flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm">
              <LuGift className="size-4 shrink-0 text-brand" aria-hidden />
              <span className="font-medium">{tournament.prizeNote}</span>
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
