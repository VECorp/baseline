import type { Metadata, Route } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import {
  LuArrowRight,
  LuBan,
  LuCalendar,
  LuCircleCheck,
  LuClock,
  LuMapPin,
  LuReceiptText,
  LuUsers,
} from "react-icons/lu"

import { PageHeader } from "@/components/page-header"
import { MyMatches } from "@/components/bracket/my-matches"
import { ButtonLink } from "@/components/button-link"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { InviteLink } from "@/components/registration/invite-link"
import { FormSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ManualPaymentCard, type ManualPaymentState } from "@/components/registration/manual-payment-card"
import { JoinDetails } from "@/components/tournaments/join-details"
import { db } from "@/lib/db"
import { env } from "@/lib/env"
import { formatDate, formatDateTime, formatMoney } from "@/lib/format"
import { METHOD_PHRASE, paymentMemo, type PaymentMethod } from "@/lib/payments/manual"
import { formatLabel } from "@/lib/tournaments/labels"
import { getTournamentBrackets, getUserEntryIds } from "@/server/queries/brackets"
import { getJoinDetails, getMyPaymentDetails, getMyRegistration } from "@/server/queries/my-registrations"
import { getProfileSummary } from "@/server/queries/profile"
import { getAppTimezone, getPaymentOptions } from "@/server/queries/settings"
import { getTeamMembers } from "@/server/queries/teams"
import { getTournamentBySlug } from "@/server/queries/tournaments"
import { unclaimedPrepaidSeats } from "@/server/services/registration"
import { requireUser } from "@/server/session"
import { isCardProvider, type PaymentProviderName } from "@/lib/db/schema"

export const metadata: Metadata = { title: "My registration" }

export default function MyRegistrationPage({ params }: PageProps<"/me/tournaments/[slug]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 md:py-10">
      <Suspense fallback={<FormSkeleton sections={2} />}>
        <MyRegistration params={params} />
      </Suspense>
    </div>
  )
}

async function MyRegistration({ params }: { params: PageProps<"/me/tournaments/[slug]">["params"] }) {
  const { slug } = await params
  const user = await requireUser(`/me/tournaments/${slug}`)
  const tournament = await getTournamentBySlug(slug)
  if (!tournament) notFound()
  const [mine, payment, timezone, divisions, myEntries, ways, profile, joinDetails] = await Promise.all([
    getMyRegistration(user.id, tournament.id),
    getMyPaymentDetails(user.id, tournament.id),
    getAppTimezone(),
    getTournamentBrackets(tournament.id),
    getUserEntryIds(tournament.id, user.id),
    getPaymentOptions(),
    getProfileSummary(user.id),
    getJoinDetails(user.id, tournament.id),
  ])
  const inBracket = divisions.some((d) => myEntries.some((id) => id in d.entries))
  if (!mine && !payment) notFound()
  const manual = manualPaymentState(payment, new Date())

  const team = mine?.team ?? null
  const isCaptain = team?.captainUserId === user.id
  const [members, prepaid] = team
    ? await Promise.all([
        getTeamMembers(team.id, team.captainUserId),
        isCaptain ? unclaimedPrepaidSeats(db, team.id) : null,
      ])
    : [[], null]
  const teamSize = tournament.rules.teamSize
  const refunded = !mine && payment
  // Everyone in a canceled tournament is refunded, so say why rather than just "refunded".
  const canceled = !mine && tournament.status === "canceled"

  return (
    <>
      <PageHeader
        back={{ href: "/me", label: "Dashboard" }}
        title={tournament.name}
        description={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <span>
              {tournament.rules.gameName} · {formatLabel(tournament.rules)}
            </span>
            <span className="flex items-center gap-1.5">
              <LuCalendar className="size-3.5" aria-hidden /> {formatDateTime(tournament.startsAt, timezone)}
            </span>
            <span className="flex items-center gap-1.5">
              <LuMapPin className="size-3.5" aria-hidden /> In person
            </span>
          </span>
        }
        actions={
          <ButtonLink href={`/tournaments/${slug}` as Route} variant="outline">
            Tournament page <LuArrowRight data-icon="inline-end" aria-hidden />
          </ButtonLink>
        }
      />

      <div className="flex flex-col gap-4">
        {manual && payment?.payment ? (
          <ManualPaymentCard
            state={manual}
            payment={{
              id: payment.payment.id,
              amountCents: payment.payment.amountCents,
              seats: payment.payment.seats,
              reference: payment.payment.reference ?? "",
              memo: paymentMemo(tournament.name, payment.payment.reference ?? ""),
              method: payment.payment.method === "cash" ? null : payment.payment.method,
              sentFrom: payment.payment.sentFrom,
              holdUntil: payment.payment.expiresAt ? formatDateTime(payment.payment.expiresAt, timezone) : null,
              sentAt: payment.payment.sentAt ? formatDateTime(payment.payment.sentAt, timezone) : null,
              reviewNote: payment.payment.reviewNote,
              payerNote: payment.payment.payerNote,
              askedAgain: payment.payment.reviewedAt !== null,
            }}
            ways={ways.manual}
            defaultSentFrom={profile?.fullName ?? user.name}
            registerHref={tournament.state.kind === "open" ? `/tournaments/${slug}/register` : null}
          />
        ) : (
          <Card className="[--card-spacing:--spacing(5)]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-semibold">
                {mine?.status === "confirmed" ? (
                  <>
                    <LuCircleCheck className="size-5 text-emerald-600 dark:text-emerald-500" aria-hidden /> You&apos;re
                    registered
                  </>
                ) : mine?.status === "pending" ? (
                  <>
                    <LuClock className="size-5 text-muted-foreground" aria-hidden /> Payment pending
                  </>
                ) : canceled ? (
                  <>
                    <LuBan className="size-5 text-muted-foreground" aria-hidden /> Tournament canceled
                  </>
                ) : (
                  "Registration refunded"
                )}
              </CardTitle>
              <CardDescription>
                {mine?.status === "pending"
                  ? "Your spot is held while you finish paying."
                  : canceled
                    ? "The organizers canceled this tournament, so it won't take place."
                    : refunded
                      ? "This registration was refunded, so you're no longer in this tournament."
                      : inBracket
                        ? "The bracket is posted. Good luck!"
                        : "We'll let you know when the bracket is posted. Your matches will show up here."}
              </CardDescription>
            </CardHeader>
            {mine?.status === "pending" && mine.checkoutUrl ? (
              <CardContent>
                <ButtonLink href={mine.checkoutUrl as Route} size="lg">
                  Finish payment <LuArrowRight data-icon="inline-end" aria-hidden />
                </ButtonLink>
              </CardContent>
            ) : joinDetails ? (
              <CardContent>
                <JoinDetails details={joinDetails} />
              </CardContent>
            ) : null}
          </Card>
        )}

        {inBracket ? (
          <div className="flex flex-col gap-2">
            <MyMatches divisions={divisions} entryIds={myEntries} timezone={timezone} />
            <Link
              href={`/tournaments/${slug}/bracket` as Route}
              className="self-end text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Full bracket
            </Link>
          </div>
        ) : null}

        {team ? (
          <Card className="[--card-spacing:--spacing(5)]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-semibold">
                <LuUsers className="size-4" aria-hidden /> Team {team.name}
              </CardTitle>
              <CardDescription>
                {members.length}/{teamSize} players{isCaptain ? " · you're the captain" : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <ul className="grid gap-2 sm:grid-cols-2">
                {members.map((m) => (
                  <li key={m.userId}>
                    <Link
                      href={m.handle ? (`/players/${m.handle}` as Route) : ("/players" as Route)}
                      className="flex items-center gap-2.5 rounded-lg border p-2.5 transition-colors hover:bg-muted/50"
                    >
                      <PlayerAvatar name={m.fullName} photoUrl={m.photoUrl} className="size-8" />
                      <span className="flex-1 truncate text-sm font-medium">{m.fullName}</span>
                      {m.isCaptain ? <Badge variant="secondary">Captain</Badge> : null}
                      {m.status === "pending" ? <Badge variant="outline">Paying</Badge> : null}
                    </Link>
                  </li>
                ))}
                {Array.from({ length: Math.max(0, teamSize - members.length) }, (_, i) => (
                  <li
                    key={i}
                    className="flex items-center gap-2.5 rounded-lg border border-dashed p-2.5 text-sm text-muted-foreground"
                  >
                    <span className="flex size-8 items-center justify-center rounded-full bg-muted text-foreground/70">
                      ?
                    </span>{" "}
                    Open spot
                  </li>
                ))}
              </ul>
              {isCaptain && members.length < teamSize ? (
                <div className="flex flex-col gap-2">
                  <p className="text-sm text-muted-foreground">
                    Share this invite link with your teammates
                    {prepaid && prepaid.unclaimed > 0
                      ? `. You've paid for ${prepaid.unclaimed} more ${prepaid.unclaimed === 1 ? "spot" : "spots"}, so they join free.`
                      : "."}
                  </p>
                  <InviteLink url={`${env.APP_URL}/join/${team.inviteCode}`} teamName={team.name} />
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {payment && !manual ? (
          <Card className="[--card-spacing:--spacing(5)]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-semibold">
                <LuReceiptText className="size-4" aria-hidden /> Payment
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-1.5 text-sm text-muted-foreground">
              {payment.source === "comp" ? (
                <p>Your entry was comped by the organizers.</p>
              ) : payment.payment?.status === "waived" ? (
                <p>The organizers waived your entry fee.</p>
              ) : payment.payment && payment.payment.payerUserId !== user.id ? (
                <p>Your captain paid for your spot.</p>
              ) : payment.payment?.status && payment.payment.succeededAt ? (
                <p>
                  Paid {formatMoney(payment.payment.amountCents)}
                  {payment.payment.seats > 1 ? ` for ${payment.payment.seats} spots` : ""}
                  {payment.payment.method ? ` ${METHOD_PHRASE[payment.payment.method]}` : ""} on{" "}
                  {formatDate(payment.payment.succeededAt, timezone)}.
                </p>
              ) : tournament.entryFeeCents === 0 ? (
                <p>Free entry.</p>
              ) : (
                <p>Not paid yet.</p>
              )}
              {payment.payment && payment.payment.refundedCents > 0 && payment.payment.payerUserId === user.id ? (
                <p>{refundLine(payment.payment, payment.refundOwed)}</p>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  )
}

/** Where a Zelle, Venmo, Cash App or PayPal entry fee stands, or null when it isn't one (or it's settled). */
function manualPaymentState(
  details: Awaited<ReturnType<typeof getMyPaymentDetails>>,
  now: Date
): ManualPaymentState | null {
  const payment = details?.payment
  if (!payment || payment.provider !== "manual") return null
  if (payment.status === "failed") return "declined"
  if (payment.status === "expired") return "expired"
  if (payment.status !== "pending") return null
  // The registration was released after its hold ran out.
  if (details.registrationStatus !== "pending") return payment.sentAt ? "spot_gone" : "expired"
  if (payment.sentAt) return "sent"
  return payment.expiresAt && payment.expiresAt <= now ? "lapsed" : "reserved"
}

function refundLine(
  payment: { refundedCents: number; provider: PaymentProviderName; method: PaymentMethod | null },
  owed: boolean
) {
  const amount = formatMoney(payment.refundedCents)
  if (!payment.method || isCardProvider(payment.provider)) return `${amount} refunded to your original payment method.`
  if (payment.method === "cash")
    return owed ? `The organizers will give you back ${amount} in cash.` : `${amount} given back in cash.`
  return owed
    ? `The organizers will send ${amount} back ${METHOD_PHRASE[payment.method]}.`
    : `${amount} sent back ${METHOD_PHRASE[payment.method]}.`
}
