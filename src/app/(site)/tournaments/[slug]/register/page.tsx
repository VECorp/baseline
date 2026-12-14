import type { Metadata, Route } from "next"
import { notFound, redirect } from "next/navigation"
import { Suspense, type ReactNode } from "react"
import { LuCalendar, LuCircleAlert, LuMapPin } from "react-icons/lu"

import { VerifyEmailBanner } from "@/components/me/verify-email-banner"
import { RegistrationForm } from "@/components/registration/registration-form"
import { ButtonLink } from "@/components/button-link"
import { FormSkeleton } from "@/components/skeletons"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { emailEnabled } from "@/lib/env"
import { formatDateTime } from "@/lib/format"
import { manualMethodsOf } from "@/lib/payments/manual"
import { ageOn } from "@/lib/players/profile-input"
import { formatLabel } from "@/lib/tournaments/labels"
import { getMyRegistration } from "@/server/queries/my-registrations"
import { getMyProfile } from "@/server/queries/profile"
import { takesEntryFees } from "@/server/payments/options"
import { getAppTimezone, getPaymentOptions } from "@/server/queries/settings"
import { getTournamentBySlug } from "@/server/queries/tournaments"
import { getWaitlistStanding } from "@/server/services/waitlist"
import { requireUser } from "@/server/session"
import { hasConfirmedEmail } from "@/server/confirm-email"

export const metadata: Metadata = { title: "Register" }

export default function RegisterPage({ params, searchParams }: PageProps<"/tournaments/[slug]/register">) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 md:py-12">
      <Suspense fallback={<FormSkeleton sections={2} />}>
        <Register params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

async function Register({
  params,
  searchParams,
}: {
  params: PageProps<"/tournaments/[slug]/register">["params"]
  searchParams: PageProps<"/tournaments/[slug]/register">["searchParams"]
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  const user = await requireUser(`/tournaments/${slug}/register`)
  const tournament = await getTournamentBySlug(slug)
  if (!tournament) notFound()
  const [timezone, profile, mine, payments, standing] = await Promise.all([
    getAppTimezone(),
    getMyProfile(user.id),
    getMyRegistration(user.id, tournament.id),
    getPaymentOptions(),
    getWaitlistStanding(user.id, tournament.id),
  ])
  // A spot opened for them from the wait list: the tournament counts as open for them.
  const spotHeld = Boolean(standing?.offerExpiresAt && standing.offerExpiresAt > new Date())
  // Registered, or a spot reserved to pay by Zelle, Venmo, Cash App or PayPal: their registration page shows where it stands.
  if (mine?.status === "confirmed" || mine?.manualPayment) redirect(`/me/tournaments/${slug}` as Route)

  const { rules } = tournament
  const tooYoung = profile ? ageOn(profile.birthDate, new Date()) < rules.minAge : false

  let blocker: ReactNode = null
  if (tournament.state.kind !== "open" && !spotHeld) {
    blocker = <Blocker title="Registration isn't open" body="This tournament isn't taking registrations right now." />
  } else if (tournament.entryFeeCents > 0 && !takesEntryFees(payments)) {
    blocker = (
      <Blocker
        title="Registration is paused"
        body="This tournament can't take entry fees right now. Check back soon."
      />
    )
  } else if (!profile?.completedAt) {
    blocker = (
      <Blocker
        title="Finish your player profile first"
        body="Brackets are built from your profile, so we need your basics and your rating."
        action={<ButtonLink href="/onboarding">Finish profile</ButtonLink>}
      />
    )
  } else if (!profile.game) {
    blocker = (
      <Blocker
        title="Add your rating to your profile"
        body="We need your rating and the year you started playing to seed you fairly."
        action={<ButtonLink href="/me/profile">Update profile</ButtonLink>}
      />
    )
  } else if (!profile.approvedAt) {
    blocker = (
      <Blocker
        title="Waiting for approval"
        body="An admin needs to approve your player card before you can sign up for tournaments. We'll email you when it's done."
        action={<ButtonLink href="/me">View your card</ButtonLink>}
      />
    )
  } else if (tooYoung) {
    blocker = (
      <Blocker
        title={`${rules.gameName} tournaments are ${rules.minAge}+`}
        body="Sorry, you're not old enough for this one yet."
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-muted-foreground">
          {rules.gameName} · {formatLabel(rules)}
        </p>
        <h1 className="mt-1 headline text-4xl leading-[0.95] sm:text-5xl">Register for {tournament.name}</h1>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <LuCalendar className="size-4" aria-hidden /> {formatDateTime(tournament.startsAt, timezone)}
          </span>
          <span className="flex items-center gap-1.5">
            <LuMapPin className="size-4" aria-hidden /> In person
          </span>
        </p>
      </div>

      {query.canceled ? (
        <Alert>
          <LuCircleAlert aria-hidden />
          <AlertDescription>
            Payment canceled. Your spot stays held for a few minutes if you want to try again.
          </AlertDescription>
        </Alert>
      ) : null}
      {!hasConfirmedEmail(user) ? <VerifyEmailBanner email={user.email} emailEnabled={emailEnabled} /> : null}

      <section className="rounded-xl border bg-card p-5 sm:p-6">
        {blocker ?? (
          <RegistrationForm
            tournamentId={tournament.id}
            slug={tournament.slug}
            feeCents={tournament.entryFeeCents}
            teamSize={rules.teamSize}
            allowSolo={rules.allowSolo}
            allowTeams={rules.allowTeams}
            payWithOptions={{
              checkout: payments.checkout,
              testCheckout: payments.testCheckout,
              manual: manualMethodsOf(payments.manual),
            }}
          />
        )}
      </section>
      {tournament.entryFeeCents > 0 && !blocker ? (
        <p className="text-center text-xs text-muted-foreground">
          Entry fees are refunded only if the organizers cancel the tournament or approve a refund.
        </p>
      ) : null}
    </div>
  )
}

function Blocker({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <h2 className="font-medium">{title}</h2>
      <p className="text-sm text-muted-foreground">{body}</p>
      {action}
    </div>
  )
}
