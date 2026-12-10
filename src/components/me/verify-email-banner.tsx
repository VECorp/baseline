"use client"

import { useState } from "react"
import { LuMailCheck } from "react-icons/lu"
import { toast } from "sonner"

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { authClient } from "@/lib/auth-client"

/** `emailEnabled` is false while the site can't send email, so there's no link to send. */
export function VerifyEmailBanner({ email, emailEnabled }: { email: string; emailEnabled: boolean }) {
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)

  async function resend() {
    setPending(true)
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/me?verified=1" })
    setPending(false)
    if (error) {
      toast.error(
        error.status === 429
          ? "Please wait a few minutes before trying again."
          : (error.message ?? "Couldn't send the email.")
      )
      return
    }
    setSent(true)
    toast.success(`Confirmation email sent to ${email}`)
  }

  if (!emailEnabled) {
    return (
      <Alert>
        <LuMailCheck aria-hidden />
        <AlertTitle>Confirm your email</AlertTitle>
        <AlertDescription>
          You need to confirm your email before registering for tournaments, and we can&apos;t send confirmation emails
          just yet. Check back soon.
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <Alert>
      <LuMailCheck aria-hidden />
      <AlertTitle>Confirm your email</AlertTitle>
      <AlertDescription>
        We sent a link to <span className="font-medium text-foreground">{email}</span>. You need to confirm it before
        registering for tournaments.
      </AlertDescription>
      <AlertAction>
        <Button size="sm" variant="outline" onClick={resend} disabled={pending || sent}>
          {pending ? <Spinner data-icon="inline-start" /> : null}
          {sent ? "Sent" : "Resend"}
        </Button>
      </AlertAction>
    </Alert>
  )
}
