import { DetailRows, Divider, EmailLayout, Muted, P, PrimaryButton } from "./layout"

// Entry fees paid by Zelle or PayPal: the player sends the money, an admin confirms it arrived.

/** Sent when a player reserves a spot: how to pay, and by when. */
export function PayEntryFeeEmail({
  name,
  tournamentName,
  amount,
  holdUntil,
  reference,
  zelle,
  paypalUrl,
  registrationUrl,
  appUrl,
}: {
  name: string
  tournamentName: string
  /** e.g. "$10" or "$40 for 4 spots". */
  amount: string
  /** When the spot is released if they haven't said they've paid. */
  holdUntil: string
  reference: string
  zelle: { recipient: string; name: string } | null
  /** A PayPal.Me link with the amount filled in. */
  paypalUrl: string | null
  /** Their registration page, where they tap "I've sent it". */
  registrationUrl: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={`Pay ${amount} to finish registering for ${tournamentName}`}
      heading="Your spot is reserved"
      appUrl={appUrl}
    >
      <P>
        Hey {name}, we&apos;re holding your spot in <strong>{tournamentName}</strong>. Send the{" "}
        <strong>{amount}</strong> entry fee and tell us by <strong>{holdUntil}</strong> to keep it.
      </P>
      <DetailRows
        rows={[
          ...(zelle ? [{ label: "Zelle", value: `${zelle.recipient} (${zelle.name})` }] : []),
          ...(paypalUrl ? [{ label: "PayPal", value: paypalUrl }] : []),
          { label: "Memo or note", value: reference },
        ]}
      />
      <P>
        Write <strong>{reference}</strong> in the Zelle memo or PayPal note, so we can match your payment. Then open
        your registration and tap <strong>I&apos;ve sent it</strong>.
      </P>
      <PrimaryButton href={registrationUrl}>Open my registration</PrimaryButton>
      <Divider />
      <Muted>You&apos;re registered once the organizers confirm your payment arrived. We&apos;ll email you then.</Muted>
    </EmailLayout>
  )
}

/** Sent when an admin couldn't find a player's payment, so their spot was released. */
export function PaymentNotReceivedEmail({
  name,
  tournamentName,
  amount,
  reference,
  note,
  registrationUrl,
  appUrl,
}: {
  name: string
  tournamentName: string
  amount: string
  reference: string | null
  note: string | null
  /** Their registration page, where they can tell the organizers they did send it. */
  registrationUrl: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={`We couldn't find your payment for ${tournamentName}`}
      heading="We couldn't find your payment"
      appUrl={appUrl}
    >
      <P>
        Hey {name}, the organizers couldn&apos;t find your <strong>{amount}</strong> entry fee for{" "}
        <strong>{tournamentName}</strong>
        {reference ? ` (code ${reference})` : ""}, so your spot was released.
      </P>
      {note ? <P>Note from the organizers: {note}</P> : null}
      <P>
        If you did send it, open your registration and tap <strong>I did send it</strong>. The organizers will check
        again.
      </P>
      <PrimaryButton href={registrationUrl}>Open my registration</PrimaryButton>
    </EmailLayout>
  )
}

/** Sent when a reserved spot's hold ran out before the player said they'd paid. */
export function ReservationReleasedEmail({
  name,
  tournamentName,
  amount,
  registrationUrl,
  appUrl,
}: {
  name: string
  tournamentName: string
  amount: string
  /** Their registration page, where they can still tell us they paid, or register again. */
  registrationUrl: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={`Your spot in ${tournamentName} was released`}
      heading="Your spot was released"
      appUrl={appUrl}
    >
      <P>
        Hey {name}, we held a spot for you in <strong>{tournamentName}</strong>, but didn&apos;t hear that you&apos;d
        sent the {amount} entry fee, so it&apos;s open again.
      </P>
      <P>
        If you already sent it, open your registration and tap I&apos;ve sent it. Otherwise you can register again if
        there&apos;s room.
      </P>
      <PrimaryButton href={registrationUrl}>Open my registration</PrimaryButton>
    </EmailLayout>
  )
}

/** Sent to admins when a player says they did send a payment the admin couldn't find. */
export function PaymentContestedEmail({
  playerName,
  tournamentName,
  amount,
  method,
  sentFrom,
  reference,
  note,
  paymentsUrl,
  appUrl,
}: {
  playerName: string
  tournamentName: string
  amount: string
  /** e.g. "Zelle" */
  method: string
  sentFrom: string | null
  reference: string | null
  note: string | null
  paymentsUrl: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={`${playerName} says they did send their payment for ${tournamentName}`}
      heading="Check a payment again"
      appUrl={appUrl}
    >
      <P>
        <strong>{playerName}</strong> says they did send their <strong>{amount}</strong> entry fee for{" "}
        <strong>{tournamentName}</strong>, after it was marked not received.
      </P>
      <DetailRows
        rows={[
          { label: "Sent by", value: method },
          ...(sentFrom ? [{ label: "Sent from", value: sentFrom }] : []),
          ...(reference ? [{ label: "Code", value: reference }] : []),
        ]}
      />
      {note ? <P>Their note: {note}</P> : null}
      <PrimaryButton href={paymentsUrl}>Open payments</PrimaryButton>
      <Muted>It&apos;s back in Payments to confirm. Confirm it once you find it, or mark it not received again.</Muted>
    </EmailLayout>
  )
}
