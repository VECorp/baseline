"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import type { z } from "zod"

import { TextareaField, TextField } from "@/components/forms/fields"
import { FormError, SubmitButton } from "@/components/forms/form-status"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { hostPageSchema, type HostPageInput } from "@/lib/hosts/input"
import { updateHostPage } from "@/server/actions/hosts"

/** The host's name and about text. Its handle stays as it was created. */
export function HostPageForm({
  hostId,
  handle,
  defaultValues,
}: {
  hostId: string
  handle: string
  defaultValues: { name: string; bio: string }
}) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm<z.input<typeof hostPageSchema>, unknown, HostPageInput>({
    resolver: zodResolver(hostPageSchema),
    defaultValues,
  })

  async function onSubmit(page: HostPageInput) {
    setError(null)
    const result = await updateHostPage({ hostId, page })
    if (!result.ok) {
      // The fields are checked as they're typed, so what's left is the server's word.
      setError(result.error)
      return
    }
    toast.success("Host page saved")
    form.reset({ name: page.name, bio: page.bio ?? "" })
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup className="gap-5">
        <FormError message={error} />
        <TextField control={form.control} name="name" label="Host name" autoComplete="organization" />
        <Field>
          <FieldLabel htmlFor="host-handle">Handle</FieldLabel>
          <p id="host-handle" className="flex h-9 items-center rounded-md bg-muted px-3 text-sm">
            /hosts/{handle}
          </p>
          <FieldDescription>
            Your page&apos;s link stays the same, so links people shared keep working.
          </FieldDescription>
        </Field>
        <TextareaField
          control={form.control}
          name="bio"
          label="About (optional)"
          rows={4}
          placeholder="Who you are, where you play, what kind of events you run..."
        />
        <SubmitButton
          pending={form.formState.isSubmitting}
          pendingLabel="Saving…"
          disabled={!form.formState.isDirty}
          className="self-start"
        >
          Save changes
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
