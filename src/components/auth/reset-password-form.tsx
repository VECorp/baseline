"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { use, useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { ButtonLink } from "@/components/button-link"
import { PasswordField } from "@/components/forms/fields"
import { FormError, FormSuccess, SubmitButton } from "@/components/forms/form-status"
import { FieldGroup } from "@/components/ui/field"
import { authClient } from "@/lib/auth-client"

const schema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters").max(128),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords don't match", path: ["confirm"] })

export function ResetPasswordForm({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = use(searchParams)
  const token = typeof params.token === "string" ? params.token : null
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { password: "", confirm: "" } })

  if (!token || params.error) {
    return (
      <div className="flex flex-col gap-4">
        <FormError message="This reset link is invalid or has expired." />
        <ButtonLink href="/forgot-password" size="lg" className="w-full">
          Request a new link
        </ButtonLink>
      </div>
    )
  }

  async function onSubmit({ password }: z.infer<typeof schema>) {
    setError(null)
    const { error } = await authClient.resetPassword({ newPassword: password, token: token! })
    if (error) {
      setError(error.message ?? "Couldn't reset your password. The link may have expired.")
      return
    }
    setDone(true)
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <FormSuccess>Your password has been updated. You can sign in with it now.</FormSuccess>
        <ButtonLink href="/sign-in" size="lg" className="w-full">
          Sign in
        </ButtonLink>
      </div>
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup className="gap-5">
        <FormError message={error} />
        <PasswordField control={form.control} name="password" label="New password" autoComplete="new-password" />
        <PasswordField control={form.control} name="confirm" label="Confirm new password" autoComplete="new-password" />
        <SubmitButton pending={form.formState.isSubmitting} pendingLabel="Saving…" size="lg" className="w-full">
          Update password
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
