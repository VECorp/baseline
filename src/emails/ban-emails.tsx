import { DetailRows, EmailLayout, FallbackLink, Muted, P, PrimaryButton } from "./layout"

/** To the super admins: a banned player appealed. */
export function BanAppealEmail({
  playerName,
  banReason,
  message,
  url,
  appUrl,
}: {
  playerName: string
  banReason: string
  message: string
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={`${playerName} appealed their ban`}
      heading={`${playerName} appealed their ban`}
      appUrl={appUrl}
    >
      <DetailRows
        rows={[
          { label: "Banned for", value: banReason },
          { label: "Their appeal", value: message },
        ]}
      />
      <PrimaryButton href={url}>Decide the appeal</PrimaryButton>
      <FallbackLink href={url} />
    </EmailLayout>
  )
}

/** To the player: what was decided about their appeal. */
export function BanAppealDecidedEmail({
  name,
  accepted,
  reply,
  signInUrl,
  appUrl,
}: {
  name: string
  accepted: boolean
  reply: string | null
  signInUrl: string
  appUrl: string
}) {
  const heading = accepted ? "Your ban was lifted" : "Your appeal was turned down"
  return (
    <EmailLayout preview={heading} heading={heading} appUrl={appUrl}>
      <P>
        Hi {name}, we read your appeal and{" "}
        {accepted ? "lifted your ban. You can sign in to Baseline Tour again." : "decided to keep your ban."}
      </P>
      {reply ? <DetailRows rows={[{ label: "From Baseline", value: reply }]} /> : null}
      {accepted ? (
        <>
          <PrimaryButton href={signInUrl}>Sign in</PrimaryButton>
          <FallbackLink href={signInUrl} />
        </>
      ) : (
        <Muted>A ban for a set time lifts itself when it ends.</Muted>
      )}
    </EmailLayout>
  )
}
