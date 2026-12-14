import { DetailRows, EmailLayout, FallbackLink, Muted, P, PrimaryButton } from "./layout"

/** Someone on a host's team asked a player to join it. */
export function HostTeamInviteEmail({
  name,
  inviterName,
  hostName,
  roleWithArticle,
  roleDescription,
  url,
  appUrl,
}: {
  name: string
  inviterName: string
  hostName: string
  /** e.g. "a co-host". */
  roleWithArticle: string
  /** What the role can do. */
  roleDescription: string
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={`${inviterName} invited you to join ${hostName}`}
      heading={`Join ${hostName}`}
      appUrl={appUrl}
    >
      <P>
        Hey {name}, {inviterName} invited you to join <strong>{hostName}</strong> on Baseline Tour as {roleWithArticle}.
      </P>
      <P>{roleDescription}</P>
      <PrimaryButton href={url}>See the invite</PrimaryButton>
      <FallbackLink href={url} />
      <Muted>If you don&apos;t want to join, you can decline it there, or just ignore this email.</Muted>
    </EmailLayout>
  )
}

/** A host asking a player to sign up for one of its tournaments. */
export function TournamentInviteEmail({
  name,
  hostName,
  tournament,
  url,
  appUrl,
}: {
  name: string
  hostName: string
  tournament: { name: string; when: string; event: string; entry: string }
  /** The tournament's registration page. */
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout preview={`${hostName} invited you to ${tournament.name}`} heading="You're invited" appUrl={appUrl}>
      <P>
        Hey {name}, {hostName} invited you to play in <strong>{tournament.name}</strong>.
      </P>
      <DetailRows
        rows={[
          { label: "When", value: tournament.when },
          { label: "Event", value: tournament.event },
          { label: "Entry", value: tournament.entry },
        ]}
      />
      <PrimaryButton href={url}>Join the tournament</PrimaryButton>
      <FallbackLink href={url} />
      <Muted>Spots go to whoever registers first, so don&apos;t wait too long.</Muted>
    </EmailLayout>
  )
}
