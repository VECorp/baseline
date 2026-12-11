import { DetailRows, EmailLayout, FallbackLink, Muted, P, PrimaryButton } from "./layout"

// What Baseline tells a host's team about its standing: strikes, pauses,
// suspensions and reinstatements.

/** A strike for one of the host's tournaments; `paused` when it was the one that paused the host. */
export function HostStrikeEmail({
  hostName,
  tournamentName,
  reason,
  message,
  standing,
  paused,
  countsUntil,
  url,
  appUrl,
}: {
  hostName: string
  tournamentName: string
  /** Why, e.g. "A player's report was upheld: Prize not delivered". */
  reason: string
  /** What the admin wrote, if anything. */
  message: string | null
  /** Where the host stands now, e.g. "It has 1 strike in the last 12 months. A second one pauses it...". */
  standing: string
  paused: boolean
  /** When this strike stops counting, e.g. "November 7, 2027". */
  countsUntil: string
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={paused ? `${hostName} is paused` : `${hostName} got a strike`}
      heading={paused ? `${hostName} is paused` : `${hostName} got a strike`}
      appUrl={appUrl}
    >
      <P>
        Baseline gave <strong>{hostName}</strong> a strike for <strong>{tournamentName}</strong>.
      </P>
      <DetailRows
        rows={[
          { label: "Why", value: reason },
          ...(message ? [{ label: "From Baseline", value: message }] : []),
          { label: "Counts until", value: countsUntil },
        ]}
      />
      <P>{standing}</P>
      <PrimaryButton href={url}>Open the workspace</PrimaryButton>
      <FallbackLink href={url} />
      <Muted>If you think this is a mistake, reply to this email and tell us what happened.</Muted>
    </EmailLayout>
  )
}

/** An admin suspended the host. */
export function HostSuspendedEmail({ hostName, reason, appUrl }: { hostName: string; reason: string; appUrl: string }) {
  return (
    <EmailLayout preview={`${hostName} is suspended`} heading={`${hostName} is suspended`} appUrl={appUrl}>
      <P>
        Baseline suspended <strong>{hostName}</strong>.
      </P>
      <DetailRows rows={[{ label: "Why", value: reason }]} />
      <P>
        Baseline runs its tournaments for now, and its team can&apos;t open the host workspace until it&apos;s
        reinstated.
      </P>
      <Muted>If you think this is a mistake, reply to this email and tell us what happened.</Muted>
    </EmailLayout>
  )
}

/** An admin reinstated a paused or suspended host. */
export function HostReinstatedEmail({ hostName, url, appUrl }: { hostName: string; url: string; appUrl: string }) {
  return (
    <EmailLayout preview={`${hostName} is active again`} heading={`${hostName} is active again`} appUrl={appUrl}>
      <P>
        Baseline reinstated <strong>{hostName}</strong>, so you can create and publish tournaments again.
      </P>
      <PrimaryButton href={url}>Open the workspace</PrimaryButton>
      <FallbackLink href={url} />
    </EmailLayout>
  )
}

/** An admin moved a tournament to this host, which runs it from now on. */
export function TournamentMovedEmail({
  hostName,
  tournamentName,
  fromHostName,
  url,
  appUrl,
}: {
  hostName: string
  tournamentName: string
  fromHostName: string
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout preview={`${hostName} runs ${tournamentName} now`} heading="A tournament to run" appUrl={appUrl}>
      <P>
        Baseline moved <strong>{tournamentName}</strong> from {fromHostName} to <strong>{hostName}</strong>, so your
        team runs it from now on: registrations, brackets, results and prizes.
      </P>
      <PrimaryButton href={url}>Open the tournament</PrimaryButton>
      <FallbackLink href={url} />
      <Muted>Its registered players stay registered. Its page now says it&apos;s hosted by {hostName}.</Muted>
    </EmailLayout>
  )
}
