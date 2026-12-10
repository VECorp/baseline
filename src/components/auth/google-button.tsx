"use client"

import { useState } from "react"
import { FcGoogle } from "react-icons/fc"

import { safeNextPath } from "@/components/auth/auth-card"
import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { authClient } from "@/lib/auth-client"

/**
 * "Continue with Google" for sign-in and sign-up, with an "or" divider under it. Renders nothing
 * until Google is set up (`enabled`), so the forms work as before without it.
 */
export function GoogleButton({ enabled }: { enabled: boolean }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!enabled) return null

  async function continueWithGoogle() {
    setError(null)
    setPending(true)
    // Keep where they were headed (e.g. a team invite). Someone new goes through onboarding first.
    const next = new URLSearchParams(window.location.search).get("next")
    const safe = safeNextPath(next, "")
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: safe || "/me",
      newUserCallbackURL: safe ? `/onboarding?next=${encodeURIComponent(safe)}` : "/onboarding",
      errorCallbackURL: window.location.pathname,
    })
    // On success the browser is on its way to Google.
    if (error) {
      setError(error.message ?? "Couldn't start Google sign-in.")
      setPending(false)
    }
  }

  return (
    <div className="mb-5 flex flex-col gap-5">
      <FormError message={error} />
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        onClick={continueWithGoogle}
        disabled={pending}
      >
        {pending ? <Spinner data-icon="inline-start" /> : <FcGoogle data-icon="inline-start" aria-hidden />}
        Continue with Google
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden>
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  )
}
