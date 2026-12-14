import type { Metadata } from "next"
import { Suspense } from "react"
import { LuArrowRight, LuClock, LuIdCard, LuPartyPopper, LuUserRoundPen } from "react-icons/lu"

import { MyTournaments } from "@/components/me/my-tournaments"
import { VerifyEmailBanner } from "@/components/me/verify-email-banner"
import { PlayerCard } from "@/components/player-card/player-card"
import { PlayerCardTilt } from "@/components/player-card/player-card-tilt"
import { ButtonLink } from "@/components/button-link"
import { PlayerCardSkeleton } from "@/components/skeletons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { emailEnabled } from "@/lib/env"
import { buildCardData } from "@/server/queries/cards"
import { getPlayerCardExtras } from "@/server/queries/player-stats"
import { listMyTournaments } from "@/server/queries/my-registrations"
import { getMyProfile } from "@/server/queries/profile"
import { getAppTimezone } from "@/server/queries/settings"
import { requireUser } from "@/server/session"
import { hasConfirmedEmail } from "@/server/confirm-email"

export const metadata: Metadata = { title: "My dashboard" }

export default function MyDashboardPage({ searchParams }: PageProps<"/me">) {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 md:py-10">
      <Suspense fallback={<DashboardSkeleton />}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid items-start gap-6 md:grid-cols-[20rem_1fr]">
        <PlayerCardSkeleton className="mx-auto max-w-[20rem]" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
    </>
  )
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/me">["searchParams"] }) {
  const user = await requireUser("/me")
  const [params, profile, extras, tournaments, timezone] = await Promise.all([
    searchParams,
    getMyProfile(user.id),
    getPlayerCardExtras(user.id),
    listMyTournaments(user.id),
    getAppTimezone(),
  ])
  const complete = Boolean(profile?.completedAt)

  return (
    <>
      <div>
        <h1 className="headline text-4xl leading-[0.95] sm:text-5xl">
          {profile ? `Hey, ${profile.fullName.split(" ")[0]}` : "Your dashboard"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">Your tournaments, results and player card in one place.</p>
      </div>

      {params.welcome && complete ? (
        <Alert>
          <LuPartyPopper aria-hidden />
          <AlertTitle>You&apos;re all set!</AlertTitle>
          <AlertDescription>
            {profile?.approvedAt
              ? "Your player card is live. Find a tournament and get on the bracket."
              : "Your player card is created. An admin will approve it soon, and then you can sign up for tournaments."}
          </AlertDescription>
        </Alert>
      ) : null}
      {complete && !profile?.approvedAt ? (
        <Alert>
          <LuClock aria-hidden />
          <AlertTitle>Waiting for approval</AlertTitle>
          <AlertDescription>
            An admin needs to approve your player card before you can sign up for tournaments. We&apos;ll email you when
            it&apos;s done.
          </AlertDescription>
        </Alert>
      ) : null}
      {params.verified && user.emailVerified ? (
        <Alert>
          <LuPartyPopper aria-hidden />
          <AlertTitle>Email confirmed</AlertTitle>
          <AlertDescription>Thanks! You can now register for tournaments.</AlertDescription>
        </Alert>
      ) : null}
      {!hasConfirmedEmail(user) ? <VerifyEmailBanner email={user.email} emailEnabled={emailEnabled} /> : null}

      {!complete ? (
        <section className="flex flex-col items-start gap-4 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-medium">Finish setting up your profile</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Add your basics and your rating and playing hand to unlock tournament registration and your player card.
            </p>
          </div>
          <ButtonLink href="/onboarding" size="lg" className="shrink-0">
            Continue setup <LuArrowRight data-icon="inline-end" aria-hidden />
          </ButtonLink>
        </section>
      ) : null}

      {profile && complete ? (
        <div className="grid items-start gap-6 md:grid-cols-[20rem_1fr]">
          <div className="mx-auto w-full max-w-[20rem]">
            <PlayerCardTilt>
              <PlayerCard player={buildCardData(profile, new Date(), extras)} preload />
            </PlayerCardTilt>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <ButtonLink href="/me/card" variant="outline">
                <LuIdCard data-icon="inline-start" aria-hidden /> Edit card
              </ButtonLink>
              <ButtonLink href="/me/profile" variant="outline">
                <LuUserRoundPen data-icon="inline-start" aria-hidden /> Edit profile
              </ButtonLink>
            </div>
          </div>
          <MyTournaments rows={tournaments} timezone={timezone} />
        </div>
      ) : null}
    </>
  )
}
