import type { Metadata, Route } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { LuCalendar, LuMapPin, LuUserPlus } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { JoinTeamButton } from "@/components/registration/join-team-button"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDateTime, formatMoney } from "@/lib/format"
import { manualMethodsOf } from "@/lib/payments/manual"
import { formatLabel } from "@/lib/tournaments/labels"
import { getMyRegistration } from "@/server/queries/my-registrations"
import { getAppTimezone, getPaymentOptions } from "@/server/queries/settings"
import { getTeamInvite } from "@/server/queries/teams"
import { getCurrentUser, signInPath } from "@/server/session"

export const metadata: Metadata = { title: "Join a team" }

export default function JoinTeamPage({ params }: PageProps<"/join/[code]">) {
  return (
    <div className="mx-auto max-w-lg px-4 py-10 sm:px-6 md:py-16">
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <JoinTeam params={params} />
      </Suspense>
    </div>
  )
}

async function JoinTeam({ params }: { params: PageProps<"/join/[code]">["params"] }) {
  const { code } = await params
  const invite = await getTeamInvite(code)
  if (!invite) notFound()
  const { team, tournament, members, prepaidUnclaimed, captainConfirmed } = invite
  const [user, timezone, payments] = await Promise.all([getCurrentUser(), getAppTimezone(), getPaymentOptions()])
  const mine = user ? await getMyRegistration(user.id, tournament.id) : null
  const teamSize = tournament.rules.teamSize
  const openSpots = Math.max(0, teamSize - members.length)
  const captain = members.find((m) => m.isCaptain)

  let action
  if (mine?.team?.id === team.id) {
    action = (
      <ButtonLink href={`/me/tournaments/${tournament.slug}` as Route} size="lg" className="w-full">
        You&apos;re on this team
      </ButtonLink>
    )
  } else if (mine) {
    action = (
      <Button size="lg" className="w-full" disabled>
        You&apos;re already registered for this tournament
      </Button>
    )
  } else if (tournament.state.kind !== "open") {
    action = (
      <Button size="lg" className="w-full" disabled>
        Registration is closed
      </Button>
    )
  } else if (!captainConfirmed) {
    action = (
      <Button size="lg" className="w-full" disabled>
        Waiting for the captain to finish registering
      </Button>
    )
  } else if (openSpots === 0) {
    action = (
      <Button size="lg" className="w-full" disabled>
        This team is full
      </Button>
    )
  } else if (!user) {
    action = (
      <div className="grid gap-2">
        <ButtonLink href={signInPath(`/join/${code}`)} size="lg" className="w-full">
          Sign in to join
        </ButtonLink>
        <ButtonLink
          href={`/sign-up?next=${encodeURIComponent(`/join/${code}`)}` as Route}
          variant="outline"
          size="lg"
          className="w-full"
        >
          New here? Create an account
        </ButtonLink>
      </div>
    )
  } else {
    const free = tournament.entryFeeCents === 0 || prepaidUnclaimed > 0
    action = (
      <JoinTeamButton
        tournamentId={tournament.id}
        slug={tournament.slug}
        inviteCode={code}
        feeCents={free ? 0 : tournament.entryFeeCents}
        payWithOptions={{
          checkout: payments.checkout,
          testCheckout: payments.testCheckout,
          manual: manualMethodsOf(payments.manual),
        }}
        label={
          free
            ? `Join Team ${team.name}${prepaidUnclaimed > 0 ? " (your spot is paid)" : ""}`
            : `Join Team ${team.name} · ${formatMoney(tournament.entryFeeCents)}`
        }
      />
    )
  }

  return (
    <section className="flex flex-col gap-6 rounded-xl border bg-card p-6 sm:p-8">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-muted">
          <LuUserPlus className="size-6" aria-hidden />
        </span>
        <p className="text-sm text-muted-foreground">
          {captain ? `${captain.fullName} invited you to join` : "You're invited to join"}
        </p>
        <h1 className="headline text-4xl leading-[0.95]">Team {team.name}</h1>
      </div>

      <div className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-4 text-sm">
        <p className="font-medium">{tournament.name}</p>
        <p className="text-muted-foreground">
          {tournament.rules.gameName} · {formatLabel(tournament.rules)}
        </p>
        <p className="flex items-center gap-2 text-muted-foreground">
          <LuCalendar className="size-4" aria-hidden /> {formatDateTime(tournament.startsAt, timezone)}
        </p>
        <p className="flex items-center gap-2 text-muted-foreground">
          <LuMapPin className="size-4" aria-hidden /> In person
        </p>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-medium">
          Roster · {members.length}/{teamSize}
        </h2>
        <ul className="flex flex-col gap-2">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 rounded-lg border p-2.5">
              <PlayerAvatar name={m.fullName} photoUrl={m.photoUrl} className="size-8" />
              <span className="flex-1 truncate text-sm font-medium">{m.fullName}</span>
              {m.isCaptain ? <Badge variant="secondary">Captain</Badge> : null}
              {m.status === "pending" ? <Badge variant="outline">Paying</Badge> : null}
            </li>
          ))}
          {Array.from({ length: openSpots }, (_, i) => (
            <li
              key={`open-${i}`}
              className="flex items-center gap-3 rounded-lg border border-dashed p-2.5 text-sm text-muted-foreground"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-muted text-foreground/70">
                ?
              </span>
              Open spot
            </li>
          ))}
        </ul>
      </div>

      {action}
    </section>
  )
}
