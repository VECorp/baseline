import { DetailRows, Divider, EmailLayout, Muted, P, PrimaryButton } from "./layout"

/** Sent when a spot opens for someone on a tournament's wait list. */
export function WaitlistSpotEmail({
  name,
  tournamentName,
  when,
  /** Free entry: they were registered right away. Otherwise the spot is held until `holdUntil`. */
  registered,
  holdUntil,
  fee,
  joinDetails,
  url,
  appUrl,
}: {
  name: string
  tournamentName: string
  when: string
  registered: boolean
  holdUntil: string | null
  fee: string | null
  joinDetails: string | null
  url: string
  appUrl: string
}) {
  return (
    <EmailLayout
      preview={registered ? `You're in: ${tournamentName}` : `A spot opened in ${tournamentName}`}
      heading={registered ? "A spot opened: you're in!" : "A spot opened for you"}
      appUrl={appUrl}
    >
      {registered ? (
        <P>
          Hey {name}, someone dropped out of <strong>{tournamentName}</strong>, and you were next on the wait list.
          You&apos;re registered.
        </P>
      ) : (
        <P>
          Hey {name}, someone dropped out of <strong>{tournamentName}</strong>, and you were next on the wait list.
          We&apos;re holding a spot for you{holdUntil ? ` until ${holdUntil}` : ""}. Register and pay the{" "}
          <strong>{fee}</strong> entry fee to take it.
        </P>
      )}
      <DetailRows rows={[{ label: "When", value: when }]} />
      {registered && joinDetails ? (
        <>
          <Divider />
          <P>
            <strong>Where to play</strong>
            <br />
            <span style={{ whiteSpace: "pre-line" }}>{joinDetails}</span>
          </P>
        </>
      ) : null}
      <PrimaryButton href={url}>{registered ? "Open my registration" : "Take my spot"}</PrimaryButton>
      {registered ? null : (
        <Muted>If you don&apos;t register in time, the spot goes to the next person on the wait list.</Muted>
      )}
    </EmailLayout>
  )
}
