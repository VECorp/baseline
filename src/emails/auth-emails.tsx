import { EmailLayout, FallbackLink, Muted, P, PrimaryButton } from "./layout"

export function VerifyEmail({ name, url, appUrl }: { name: string; url: string; appUrl: string }) {
  return (
    <EmailLayout
      preview="Confirm your email to finish setting up Baseline Tour"
      heading="Confirm your email"
      appUrl={appUrl}
    >
      <P>Hey {name}, welcome to Baseline Tour!</P>
      <P>Confirm your email address so we can send you registration receipts, bracket updates and match times.</P>
      <PrimaryButton href={url}>Confirm email</PrimaryButton>
      <FallbackLink href={url} />
      <Muted>If you didn&apos;t create a Baseline Tour account, you can ignore this email.</Muted>
    </EmailLayout>
  )
}

export function ResetPasswordEmail({ name, url, appUrl }: { name: string; url: string; appUrl: string }) {
  return (
    <EmailLayout preview="Reset your Baseline Tour password" heading="Reset your password" appUrl={appUrl}>
      <P>Hey {name}, we got a request to reset your Baseline Tour password.</P>
      <PrimaryButton href={url}>Choose a new password</PrimaryButton>
      <FallbackLink href={url} />
      <Muted>
        This link expires in one hour. If you didn&apos;t ask for this, you can ignore this email; your password
        won&apos;t change.
      </Muted>
    </EmailLayout>
  )
}
