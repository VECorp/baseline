import type { Route } from "next"
import { LuArrowRight, LuCircleCheck, LuClock, LuGitFork, LuHourglass, LuUsers } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { JoinDetails } from "@/components/tournaments/join-details"
import { JoinWaitlistButton, LeaveWaitlistButton } from "@/components/tournaments/waitlist-buttons"
import { Button } from "@/components/ui/button"
import { formatDateTime, formatMoney } from "@/lib/format"
import type { TournamentSummary } from "@/server/queries/tournaments"
import { getJoinDetails, getMyRegistration } from "@/server/queries/my-registrations"
import { getWaitlistLength } from "@/server/queries/waitlist"
import { getCurrentUser, signInPath } from "@/server/session"
import { getWaitlistStanding } from "@/server/services/waitlist"

/** The call to action on a tournament page: depends on who's looking and the registration state. */
export async function RegisterPanel({ tournament, timezone }: { tournament: TournamentSummary; timezone: string }) {
  const user = await getCurrentUser()
  const registerPath = `/tournaments/${tournament.slug}/register` as Route
  const mine = user ? await getMyRegistration(user.id, tournament.id) : null
  const { state } = tournament
  const bracketsOut = state.kind === "posted" || state.kind === "live" || state.kind === "completed"
  const bracketLink = bracketsOut ? (
    <ButtonLink href={`/tournaments/${tournament.slug}/bracket` as Route} size="lg" className="w-full">
      <LuGitFork data-icon="inline-start" aria-hidden /> {state.kind === "completed" ? "View results" : "View bracket"}
    </ButtonLink>
  ) : null

  if (user && mine?.status === "confirmed") {
    const joinDetails = await getJoinDetails(user.id, tournament.id)
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 font-medium">
          <LuCircleCheck className="size-5 text-emerald-600 dark:text-emerald-500" aria-hidden /> You&apos;re registered
        </p>
        {joinDetails ? <JoinDetails details={joinDetails} /> : null}
        {mine.team ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LuUsers className="size-4" aria-hidden /> Team {mine.team.name}
          </p>
        ) : null}
        {bracketLink}
        <ButtonLink href={`/me/tournaments/${tournament.slug}` as Route} variant="outline" size="lg" className="w-full">
          My registration
        </ButtonLink>
      </div>
    )
  }
  if (mine?.manualPayment) {
    const sent = mine.manualPayment.sentAt !== null
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {sent ? <LuHourglass className="size-4" aria-hidden /> : <LuClock className="size-4" aria-hidden />}
          {sent
            ? "Payment sent. The organizers are checking it."
            : `Your spot is held until ${mine.holdExpiresAt ? formatDateTime(mine.holdExpiresAt, timezone).split(" · ")[1] : "soon"}`}
        </p>
        <ButtonLink
          href={`/me/tournaments/${tournament.slug}` as Route}
          size="lg"
          variant={sent ? "outline" : "default"}
          className="w-full"
        >
          {sent ? "My registration" : "Finish paying"}
          {sent ? null : <LuArrowRight data-icon="inline-end" aria-hidden />}
        </ButtonLink>
      </div>
    )
  }
  if (mine?.status === "pending" && mine.checkoutUrl) {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <LuClock className="size-4" aria-hidden /> Your spot is held until{" "}
          {mine.holdExpiresAt ? formatDateTime(mine.holdExpiresAt, timezone).split(" · ")[1] : "soon"}
        </p>
        <ButtonLink href={mine.checkoutUrl as Route} size="lg" className="w-full">
          Finish payment <LuArrowRight data-icon="inline-end" aria-hidden />
        </ButtonLink>
      </div>
    )
  }

  // Full: wait for a spot. When someone drops out, the first in line gets the next one.
  const standing = user && !mine && state.kind !== "closed" ? await getWaitlistStanding(user.id, tournament.id) : null
  if (standing?.offerExpiresAt && standing.offerExpiresAt > new Date()) {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <LuClock className="size-4" aria-hidden /> A spot opened for you. It&apos;s held until{" "}
          {formatDateTime(standing.offerExpiresAt, timezone)}.
        </p>
        <ButtonLink href={registerPath} size="lg" variant="brand" className="h-11 w-full text-[0.95rem]">
          Take my spot
          {tournament.entryFeeCents ? ` · ${formatMoney(tournament.entryFeeCents)}` : ""}
          <LuArrowRight data-icon="inline-end" aria-hidden />
        </ButtonLink>
        <LeaveWaitlistButton tournamentId={tournament.id} label="I don't want it" />
      </div>
    )
  }
  if (state.kind === "full") {
    const waiting = await getWaitlistLength(tournament.id)
    if (standing) {
      return (
        <div className="flex flex-col gap-3">
          <p className="flex items-center gap-2 text-sm font-medium">
            <LuHourglass className="size-4" aria-hidden /> You&apos;re #{Math.max(standing.position, 1)} on the wait
            list
          </p>
          <p className="text-xs text-muted-foreground">
            This tournament is full. If someone drops out, you get the spot and we email you.
          </p>
          <LeaveWaitlistButton tournamentId={tournament.id} />
        </div>
      )
    }
    const { rules } = tournament
    if (rules.teamSize > 1 && !rules.allowSolo) {
      return (
        <Button size="lg" className="w-full" disabled>
          This tournament is full
        </Button>
      )
    }
    return (
      <div className="flex flex-col gap-2">
        {user ? (
          <JoinWaitlistButton tournamentId={tournament.id} />
        ) : (
          <ButtonLink
            href={signInPath(registerPath)}
            size="lg"
            variant="brand"
            className="h-11 w-full text-[0.95rem] md:h-11"
          >
            Sign in to join the wait list
          </ButtonLink>
        )}
        <p className="text-center text-xs text-muted-foreground">This tournament is full · {waiting} waiting</p>
      </div>
    )
  }

  if (state.kind === "open") {
    const price = tournament.entryFeeCents ? `${formatMoney(tournament.entryFeeCents)} entry` : "Free"
    return (
      <div className="flex flex-col gap-2">
        <ButtonLink
          href={user ? registerPath : signInPath(registerPath)}
          size="lg"
          variant="brand"
          className="h-11 w-full text-[0.95rem] md:h-11"
        >
          {user ? "Register" : "Sign in to register"} · {price}
        </ButtonLink>
        <p className="text-center text-xs text-muted-foreground">
          {state.spotsLeft > 0
            ? `${state.spotsLeft} ${tournament.rules.teamSize > 1 ? "team " : ""}spot${state.spotsLeft === 1 ? "" : "s"} left`
            : `${state.seatsLeft} solo spot${state.seatsLeft === 1 ? "" : "s"} left`}{" "}
          · closes {formatDateTime(tournament.registrationDeadline, timezone)}
        </p>
      </div>
    )
  }

  if (bracketsOut) return bracketLink

  const message: Record<typeof state.kind, string> = {
    draft: "Not open yet",
    closed: "Registration has closed",
    canceled: "This tournament was canceled",
  }
  return (
    <Button size="lg" className="w-full" disabled>
      {message[state.kind]}
    </Button>
  )
}
