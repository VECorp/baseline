import { METHOD_PHRASE, type PaymentMethod } from "@/lib/payments/manual"
import { Link } from "@react-email/components"

import { colors, DetailRows, Divider, EmailLayout, Muted, P, PrimaryButton } from "./layout"

/** Money paid by hand (Zelle, Venmo, Cash App, PayPal, cash) that an admin sends back: still to send, or sent. */
export type ByHandRefund = { method: PaymentMethod; state: "owed" | "sent" }

type TournamentInfo = {
  name: string
  url: string
  when: string
  /** The game, format and mode, e.g. "Tennis · Doubles · Clay". */
  event: string
}

export function RegistrationConfirmedEmail({
  name,
  tournament,
  paid,
  team,
  joinDetails,
  myRegistrationUrl,
  appUrl,
}: {
  name: string
  tournament: TournamentInfo
  /** e.g. "$20.00" or "$60.00 for 3 spots"; null for free / covered seats. */
  paid: string | null
  team: { name: string; inviteUrl: string | null; teamSize: number } | null
  /** Where to play (e.g. the courts and a check-in time), from the organizers. */
  joinDetails: string
  /** Where the latest court details always are. */
  myRegistrationUrl: string
  appUrl: string
}) {
  return (
    <EmailLayout preview={`You're in: ${tournament.name}`} heading="You're in!" appUrl={appUrl}>
      <P>
        Hey {name}, you&apos;re registered for <strong>{tournament.name}</strong>.
        {team ? ` You're playing for Team ${team.name}.` : ""}
      </P>
      <DetailRows
        rows={[
          { label: "When", value: tournament.when },
          { label: "Event", value: tournament.event },
          ...(paid ? [{ label: "Paid", value: paid }] : []),
        ]}
      />
      <Divider />
      <P>
        <strong>Where to play</strong>
        <br />
        <span style={{ whiteSpace: "pre-line" }}>{joinDetails}</span>
      </P>
      <Muted>
        If the organizers change this, the latest is always on{" "}
        <Link href={myRegistrationUrl} style={{ color: colors.muted }}>
          your registration page
        </Link>
        .
      </Muted>
      <Divider />
      {team?.inviteUrl ? (
        <>
          <P>
            You&apos;re the captain. Send this link to your teammates so they can join Team {team.name} ({team.teamSize}{" "}
            players per team):
          </P>
          <PrimaryButton href={team.inviteUrl}>Team invite link</PrimaryButton>
          <Muted>{team.inviteUrl}</Muted>
        </>
      ) : (
        <PrimaryButton href={tournament.url}>View tournament</PrimaryButton>
      )}
      <Muted>We&apos;ll email you when the bracket is posted. Good luck, have fun!</Muted>
    </EmailLayout>
  )
}

export function RefundEmail({
  name,
  tournamentName,
  amount,
  reason,
  byHand,
  appUrl,
}: {
  name: string
  tournamentName: string
  amount: string
  reason: string | null
  /** Null for a card refund. */
  byHand: ByHandRefund | null
  appUrl: string
}) {
  const heading = !byHand
    ? "Your refund is on the way"
    : byHand.state === "owed"
      ? "Your refund is coming"
      : "Your refund was sent"
  return (
    <EmailLayout preview={`Refund for ${tournamentName}`} heading={heading} appUrl={appUrl}>
      <P>
        Hey {name},{" "}
        {!byHand ? (
          <>
            we&apos;ve refunded <strong>{amount}</strong> for <strong>{tournamentName}</strong>.
          </>
        ) : byHand.state === "owed" && byHand.method === "cash" ? (
          <>
            the organizers will give you back your <strong>{amount}</strong> for <strong>{tournamentName}</strong> in
            cash.
          </>
        ) : byHand.state === "owed" ? (
          <>
            the organizers will send your <strong>{amount}</strong> for <strong>{tournamentName}</strong> back{" "}
            {METHOD_PHRASE[byHand.method]}.
          </>
        ) : byHand.method === "cash" ? (
          <>
            the organizers gave you back your <strong>{amount}</strong> for <strong>{tournamentName}</strong> in cash.
          </>
        ) : (
          <>
            the organizers sent your <strong>{amount}</strong> for <strong>{tournamentName}</strong> back{" "}
            {METHOD_PHRASE[byHand.method]}.
          </>
        )}
      </P>
      {reason ? <P>Note from the organizers: {reason}</P> : null}
      {!byHand ? (
        <Muted>Refunds to your card usually show up within 5-10 business days, depending on your bank.</Muted>
      ) : byHand.state === "owed" ? (
        <Muted>We&apos;ll email you again once it&apos;s sent.</Muted>
      ) : null}
    </EmailLayout>
  )
}

export function TournamentCanceledEmail({
  name,
  tournamentName,
  refund,
  paymentToCheck,
  reason,
  appUrl,
}: {
  name: string
  tournamentName: string
  /** What they get back; `byHand` is null for a card refund. */
  refund: { amount: string; byHand: ByHandRefund | null } | null
  /** They said they'd sent a Zelle, Venmo, Cash App or PayPal payment that the organizers hadn't confirmed yet. */
  paymentToCheck: boolean
  reason: string | null
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={`${tournamentName} has been canceled`}
      heading={`${tournamentName} is canceled`}
      appUrl={appUrl}
    >
      <P>Hey {name}, unfortunately this tournament has been canceled.</P>
      {reason ? <P>From the organizers: {reason}</P> : null}
      {refund?.byHand?.method === "cash" ? (
        <P>The organizers will give you back your {refund.amount} in cash.</P>
      ) : refund?.byHand ? (
        <P>
          The organizers will send your {refund.amount} back {METHOD_PHRASE[refund.byHand.method]}. We&apos;ll email you
          once it&apos;s sent.
        </P>
      ) : refund ? (
        <P>
          We&apos;ve refunded {refund.amount} to your original payment method. It usually takes 5-10 business days to
          appear.
        </P>
      ) : paymentToCheck ? (
        <P>
          You told us you&apos;d sent your entry fee. Once the organizers confirm it arrived, they&apos;ll send it back.
        </P>
      ) : null}
      <PrimaryButton href={`${appUrl}/tournaments`}>Find another tournament</PrimaryButton>
    </EmailLayout>
  )
}

export function TeamInviteEmail({
  name,
  captainName,
  teamName,
  tournament,
  inviteUrl,
  appUrl,
}: {
  name: string
  captainName: string
  teamName: string
  tournament: TournamentInfo
  inviteUrl: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={`${captainName} wants you on Team ${teamName}`}
      heading={`Join Team ${teamName}`}
      appUrl={appUrl}
    >
      <P>
        Hey {name}, {captainName} invited you to play on <strong>Team {teamName}</strong> in {tournament.name}.
      </P>
      <DetailRows
        rows={[
          { label: "When", value: tournament.when },
          { label: "Event", value: tournament.event },
        ]}
      />
      <PrimaryButton href={inviteUrl}>Join the team</PrimaryButton>
      <Muted>If your captain already paid for your spot, joining is free.</Muted>
    </EmailLayout>
  )
}
