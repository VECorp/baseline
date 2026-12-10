import { EmailLayout, FallbackLink, P, PrimaryButton } from "./layout"

/** To the player: an admin approved their player card, so they can sign up for tournaments. */
export function PlayerApprovedEmail({
  name,
  tournamentsUrl,
  appUrl,
}: {
  name: string
  tournamentsUrl: string
  appUrl: string
}) {
  return (
    <EmailLayout preview="Your player card is approved" heading="You're in" appUrl={appUrl}>
      <P>Hi {name}, an admin approved your player card. You can now sign up for tournaments.</P>
      <PrimaryButton href={tournamentsUrl}>Find a tournament</PrimaryButton>
      <FallbackLink href={tournamentsUrl} />
    </EmailLayout>
  )
}

/** To the admins: a new player finished their card and is waiting to be approved. */
export function PlayerWaitingEmail({ playerName, url, appUrl }: { playerName: string; url: string; appUrl: string }) {
  return (
    <EmailLayout preview={`${playerName} is waiting for approval`} heading="A new player is waiting" appUrl={appUrl}>
      <P>{playerName} finished their player card. Approve them so they can sign up for tournaments.</P>
      <PrimaryButton href={url}>Review player</PrimaryButton>
      <FallbackLink href={url} />
    </EmailLayout>
  )
}
