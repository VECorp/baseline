"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { TextField } from "@/components/forms/fields"
import { FormError, FormSuccess, SubmitButton } from "@/components/forms/form-status"
import { FieldGroup } from "@/components/ui/field"
import { authClient } from "@/lib/auth-client"

const schema = z.object({ email: z.email("Enter a valid email address") })

export function ForgotPasswordForm() {
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: "" } })

  async function onSubmit({ email }: z.infer<typeof schema>) {
    setError(null)
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" })
    if (error) {
      setError(
        error.status === 429
          ? "Too many requests. Please wait a few minutes and try again."
          : (error.message ?? "Couldn't send the email.")
      )
      return
    }
    setSentTo(email)
  }

  if (sentTo) {
    return (
      <FormSuccess>
        If there&apos;s an account for <span className="font-medium text-foreground">{sentTo}</span>, a reset link is on
        its way. It expires in one hour.
      </FormSuccess>
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup className="gap-5">
        <FormError message={error} />
        <TextField
          control={form.control}
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
        />
        <SubmitButton pending={form.formState.isSubmitting} pendingLabel="Sending…" size="lg" className="w-full">
          Send reset link
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
