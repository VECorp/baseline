"use client"

import { useState } from "react"
import { FcGoogle } from "react-icons/fc"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { authClient } from "@/lib/auth-client"

/**
 * Adds Google as a way to sign in to the account they're signed in to. They proved it's theirs
 * by signing in, so this works even before their email is confirmed (unlike Continue with Google).
 */
export function LinkGoogleButton() {
  const [pending, setPending] = useState(false)

  async function link() {
    setPending(true)
    const { error } = await authClient.linkSocial({
      provider: "google",
      callbackURL: "/me/profile?linked=google",
      errorCallbackURL: "/me/profile",
    })
    // On success the browser is on its way to Google.
    if (error) {
      toast.error(error.message ?? "Couldn't start linking Google.")
      setPending(false)
    }
  }

  return (
    <Button variant="outline" onClick={link} disabled={pending}>
      {pending ? <Spinner data-icon="inline-start" /> : <FcGoogle data-icon="inline-start" aria-hidden />}
      Link Google
    </Button>
  )
}
