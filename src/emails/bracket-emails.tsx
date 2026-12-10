import { DetailRows, EmailLayout, Muted, P, PrimaryButton } from "./layout"

export function BracketPublishedEmail({
  name,
  tournamentName,
  divisionName,
  firstMatch,
  url,
  appUrl,
}: {
  name: string
  tournamentName: string
  divisionName: string | null
  /** e.g. { opponent: "Maya Chen", label: "QF 2", when: "Sat · 10:30 AM", court: "Lobby 1" }, or null for a bye. */
  firstMatch: { opponent: string | null; label: string; when: string | null; court: string | null } | null
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout preview={`The ${tournamentName} bracket is posted`} heading="The bracket is posted" appUrl={appUrl}>
      <P>
        Hey {name}, the bracket for <strong>{tournamentName}</strong>
        {divisionName ? ` (${divisionName})` : ""} is live.
      </P>
      {firstMatch?.opponent ? (
        <DetailRows
          rows={[
            { label: "First match", value: `${firstMatch.label} vs ${firstMatch.opponent}` },
            ...(firstMatch.when ? [{ label: "When", value: firstMatch.when }] : []),
            ...(firstMatch.court ? [{ label: "Lobby", value: firstMatch.court }] : []),
          ]}
        />
      ) : firstMatch ? (
        <P>You have a first-round bye, so you start in {firstMatch.label}.</P>
      ) : null}
      <PrimaryButton href={url}>View the bracket</PrimaryButton>
      <Muted>Good luck out there!</Muted>
    </EmailLayout>
  )
}

export function OpponentChangedEmail({
  name,
  tournamentName,
  matchLabel,
  opponent,
  url,
  appUrl,
}: {
  name: string
  tournamentName: string
  matchLabel: string
  opponent: string | null
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout preview={`Bracket update for ${tournamentName}`} heading="Your bracket was updated" appUrl={appUrl}>
      <P>
        Hey {name}, the organizers adjusted the <strong>{tournamentName}</strong> bracket.
      </P>
      <P>
        {opponent
          ? `Your ${matchLabel} opponent is now ${opponent}.`
          : `Your ${matchLabel} opponent changed (you may have a bye).`}
      </P>
      <PrimaryButton href={url}>View the bracket</PrimaryButton>
    </EmailLayout>
  )
}

export function BracketsDraftedEmail({
  tournamentName,
  drafted,
  entries,
  flags,
  url,
  appUrl,
}: {
  tournamentName: string
  /** Whether there were enough players for a bracket. */
  drafted: boolean
  entries: number
  flags: number
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={`Review the ${tournamentName} bracket`}
      heading="Your bracket is ready to review"
      appUrl={appUrl}
    >
      <P>
        Registration for <strong>{tournamentName}</strong> closed.{" "}
        {drafted
          ? `We drafted the bracket from ${entries} ${entries === 1 ? "entry" : "entries"}.`
          : "There weren't enough players for a bracket."}
        {flags ? ` ${flags === 1 ? "One thing needs" : `${flags} things need`} your attention.` : ""}
      </P>
      <P>Players aren&apos;t told anything until you publish, so take your time to adjust the matchups.</P>
      <PrimaryButton href={url}>Review the bracket</PrimaryButton>
    </EmailLayout>
  )
}
