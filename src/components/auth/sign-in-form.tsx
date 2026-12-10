"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { safeNextPath } from "@/components/auth/auth-card"
import { PasswordField, TextField } from "@/components/forms/fields"
import { FormError, SubmitButton } from "@/components/forms/form-status"
import { FieldGroup } from "@/components/ui/field"
import { authClient } from "@/lib/auth-client"

const schema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
})

export function SignInForm() {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  // Banned: the error says why, and links to an appeal.
  const [bannedEmail, setBannedEmail] = useState<string | null>(null)
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } })

  async function onSubmit(values: z.infer<typeof schema>) {
    setError(null)
    setBannedEmail(null)
    const { error } = await authClient.signIn.email(values)
    if (error) {
      if (error.code === "BANNED_USER") setBannedEmail(values.email)
      setError(
        error.status === 429
          ? "Too many attempts. Please wait a minute and try again."
          : (error.message ?? "Couldn't sign you in.")
      )
      return
    }
    const next = safeNextPath(new URLSearchParams(window.location.search).get("next"))
    router.replace(next as never)
    router.refresh()
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup className="gap-5">
        <FormError message={error} />
        {bannedEmail ? (
          <p className="-mt-2 text-sm text-muted-foreground">
            Think it&apos;s a mistake?{" "}
            <Link
              href={`/appeal?email=${encodeURIComponent(bannedEmail)}`}
              className="font-medium text-foreground underline underline-offset-4"
            >
              Appeal this ban
            </Link>
          </p>
        ) : null}
        <TextField
          control={form.control}
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
        />
        <div className="relative">
          <PasswordField control={form.control} name="password" label="Password" />
          <Link
            href="/forgot-password"
            className="absolute top-0 right-0 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            Forgot password?
          </Link>
        </div>
        <SubmitButton pending={form.formState.isSubmitting} pendingLabel="Signing in…" size="lg" className="w-full">
          Sign in
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
