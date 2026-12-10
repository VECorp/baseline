"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import type { Route } from "next"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { PasswordField, TextField } from "@/components/forms/fields"
import { FormError, SubmitButton } from "@/components/forms/form-status"
import { FieldGroup } from "@/components/ui/field"
import { authClient } from "@/lib/auth-client"

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters").max(128),
})

export function SignUpForm() {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "" },
  })

  async function onSubmit(values: z.infer<typeof schema>) {
    setError(null)
    const { error } = await authClient.signUp.email({ ...values, callbackURL: "/me?verified=1" })
    if (error) {
      setError(
        error.status === 429
          ? "Too many attempts. Please wait a minute and try again."
          : (error.message ?? "Couldn't create your account.")
      )
      return
    }
    // Keep where they were headed (e.g. a team invite) through onboarding.
    const next = new URLSearchParams(window.location.search).get("next")
    const safe = next && next.startsWith("/") && !next.startsWith("//") ? next : null
    router.replace((safe ? `/onboarding?next=${encodeURIComponent(safe)}` : "/onboarding") as Route)
    router.refresh()
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup className="gap-5">
        <FormError message={error} />
        <TextField control={form.control} name="name" label="Name" autoComplete="name" placeholder="Jordan Rivera" />
        <TextField
          control={form.control}
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
        />
        <PasswordField
          control={form.control}
          name="password"
          label="Password"
          autoComplete="new-password"
          description="At least 8 characters."
        />
        <SubmitButton
          pending={form.formState.isSubmitting}
          pendingLabel="Creating account…"
          size="lg"
          className="w-full"
        >
          Create account
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
