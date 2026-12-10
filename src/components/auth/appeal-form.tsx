"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { PasswordField, TextareaField, TextField } from "@/components/forms/fields"
import { FormError, FormSuccess, SubmitButton } from "@/components/forms/form-status"
import { FieldGroup } from "@/components/ui/field"
import { appealBan } from "@/server/actions/ban-appeals"

const schema = z.object({
  email: z.email("Enter the email you sign in with"),
  password: z.string().min(1, "Enter your password"),
  message: z
    .string()
    .trim()
    .min(20, "Tell us a bit more (at least 20 characters)")
    .max(2000, "At most 2000 characters"),
})
type Values = z.infer<typeof schema>

/** A banned player's appeal: their account's email and password show it's theirs. */
export function AppealForm({ email }: { email: string }) {
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email, password: "", message: "" } })

  async function onSubmit(values: Values) {
    setError(null)
    const result = await appealBan(values)
    if (!result.ok) {
      setError(result.error)
      for (const [field, messages] of Object.entries(result.fieldErrors ?? {})) {
        if (messages?.[0]) form.setError(field as keyof Values, { message: messages[0] })
      }
      return
    }
    setSent(true)
  }

  if (sent) {
    return (
      <FormSuccess>
        Your appeal is in. We&apos;ll email you at{" "}
        <span className="font-medium text-foreground">{form.getValues("email")}</span> when it&apos;s decided.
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
        <PasswordField control={form.control} name="password" label="Password" />
        <TextareaField
          control={form.control}
          name="message"
          label="Why should we lift your ban?"
          description="Tell us what happened. You can appeal each ban once."
          rows={5}
          maxLength={2000}
        />
        <SubmitButton pending={form.formState.isSubmitting} pendingLabel="Sending…" size="lg" className="w-full">
          Send appeal
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
