import type { Metadata, Route } from "next"
import { notFound, redirect } from "next/navigation"
import { Suspense } from "react"
import { LuCalendar, LuCalendarPlus, LuCircleCheck, LuMapPin } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { InviteLink } from "@/components/registration/invite-link"
import { PaymentStatusPoller } from "@/components/registration/payment-status-poller"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { JoinDetails } from "@/components/tournaments/join-details"
import { emailEnabled, env } from "@/lib/env"
import { formatDateTime } from "@/lib/format"
import { getJoinDetails, getMyRegistration } from "@/server/queries/my-registrations"
import { getAppTimezone } from "@/server/queries/settings"
import { getTournamentBySlug } from "@/server/queries/tournaments"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "You're in" }

export default function RegistrationSuccessPage({
  params,
  searchParams,
}: PageProps<"/tournaments/[slug]/register/success">) {
  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:px-6 md:py-16">
      <Suspense fallback={<Skeleton className="h-80 rounded-xl" />}>
        <Success params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Success({
  params,
  searchParams,
}: {
  params: PageProps<"/tournaments/[slug]/register/success">["params"]
  searchParams: PageProps<"/tournaments/[slug]/register/success">["searchParams"]
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  const user = await requireUser(`/tournaments/${slug}`)
  const tournament = await getTournamentBySlug(slug)
  if (!tournament) notFound()
  const [mine, timezone, joinDetails] = await Promise.all([
    getMyRegistration(user.id, tournament.id),
    getAppTimezone(),
    getJoinDetails(user.id, tournament.id),
  ])
  const paymentId = typeof query.payment === "string" ? query.payment : null

  if (mine?.status !== "confirmed") {
    if (!paymentId) redirect(`/tournaments/${slug}` as Route)
    return (
      <section className="rounded-xl border bg-card p-6">
        <PaymentStatusPoller paymentId={paymentId} slug={slug} />
      </section>
    )
  }

  const isCaptain = mine.team?.captainUserId === user.id
  return (
    <section className="flex flex-col gap-6 rounded-xl border bg-card p-6 sm:p-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <LuCircleCheck className="size-8" aria-hidden />
        </span>
        <h1 className="headline text-5xl leading-[0.95]">You&apos;re in!</h1>
        <p className="text-muted-foreground">
          You&apos;re registered for <span className="font-medium text-foreground">{tournament.name}</span>
          {mine.team ? ` with Team ${mine.team.name}` : ""}.
          {emailEnabled ? " A confirmation is on its way to your inbox." : null}
        </p>
      </div>
      <dl className="flex flex-col gap-2 rounded-lg bg-muted/50 p-4 text-sm">
        <div className="flex items-center gap-2">
          <LuCalendar className="size-4 text-muted-foreground" aria-hidden />
          <dt className="sr-only">When</dt>
          <dd>{formatDateTime(tournament.startsAt, timezone)}</dd>
        </div>
        <div className="flex items-center gap-2">
          <LuMapPin className="size-4 text-muted-foreground" aria-hidden />
          <dt className="sr-only">Where</dt>
          <dd>In person</dd>
        </div>
      </dl>
      {joinDetails ? <JoinDetails details={joinDetails} /> : null}
      {mine.team && isCaptain ? (
        <div className="flex flex-col gap-2">
          <h2 className="font-medium">Invite your teammates</h2>
          <p className="text-sm text-muted-foreground">
            Send this link to your crew. Teams are {tournament.rules.teamSize} players.
          </p>
          <InviteLink url={`${env.APP_URL}/join/${mine.team.inviteCode}`} teamName={mine.team.name} />
        </div>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <ButtonLink href={`/me/tournaments/${slug}` as Route} size="lg">
          My registration
        </ButtonLink>
        <a href={`/tournaments/${slug}/calendar`} className={buttonVariants({ variant: "outline", size: "lg" })}>
          <LuCalendarPlus data-icon="inline-start" aria-hidden /> Add to calendar
        </a>
      </div>
    </section>
  )
}
