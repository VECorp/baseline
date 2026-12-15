import { DetailRows, EmailLayout, FallbackLink, P, PrimaryButton } from "./layout"

/** To a listed player: someone nearby asked to play. */
export function PlayRequestEmail({
  name,
  fromName,
  when,
  message,
  url,
  appUrl,
}: {
  name: string
  fromName: string
  when: string | null
  message: string | null
  url: string
  appUrl: string
}) {
  const rows = [
    ...(when ? [{ label: "When", value: when }] : []),
    ...(message ? [{ label: "Message", value: message }] : []),
  ]
  return (
    <EmailLayout preview={`${fromName} wants to play`} heading={`${fromName} wants to play`} appUrl={appUrl}>
      <P>
        Hi {name}, {fromName} found you on Find a partner and asked to play. Say yes and you&apos;ll both see each
        other&apos;s contact details.
      </P>
      {rows.length ? <DetailRows rows={rows} /> : null}
      <PrimaryButton href={url}>Answer</PrimaryButton>
      <FallbackLink href={url} />
    </EmailLayout>
  )
}

/** To whoever asked: the other player said yes, with how to reach them. */
export function PlayAcceptedEmail({
  name,
  partnerName,
  partnerEmail,
  partnerPhone,
  url,
  appUrl,
}: {
  name: string
  partnerName: string
  partnerEmail: string
  partnerPhone: string | null
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout preview={`${partnerName} said yes`} heading={`${partnerName} said yes`} appUrl={appUrl}>
      <P>
        Hi {name}, {partnerName} wants to play. Get in touch to pick a time and a court.
      </P>
      <DetailRows
        rows={[
          { label: "Email", value: partnerEmail },
          ...(partnerPhone ? [{ label: "Phone", value: partnerPhone }] : []),
        ]}
      />
      <PrimaryButton href={url}>See your requests</PrimaryButton>
      <FallbackLink href={url} />
    </EmailLayout>
  )
}
