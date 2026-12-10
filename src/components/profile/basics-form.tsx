"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { LuCheck, LuX } from "react-icons/lu"

import { TextField } from "@/components/forms/fields"
import { FormError, SubmitButton } from "@/components/forms/form-status"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { basicsSchema, suggestHandle, type BasicsFormInput, type BasicsInput } from "@/lib/players/profile-input"
import type { ActionResult } from "@/server/action"
import { checkHandle, saveBasics } from "@/server/actions/profile"

type HandleCheck = { handle: string; available: boolean; message: string | null }

export function BasicsForm({
  defaultValues,
  savedHandle,
  onSaved,
  submitLabel = "Save",
  action = saveBasics,
}: {
  defaultValues: BasicsFormInput
  /** The player's current handle (null before their profile exists). */
  savedHandle: string | null
  onSaved: (result: { handle: string }) => void
  submitLabel?: string
  /** Defaults to saving the signed-in player's own profile. */
  action?: (values: BasicsInput) => Promise<ActionResult<{ handle: string }>>
}) {
  const [error, setError] = useState<string | null>(null)
  const [handleCheck, setHandleCheck] = useState<HandleCheck | null>(null)
  const form = useForm<BasicsFormInput, unknown, BasicsInput>({ resolver: zodResolver(basicsSchema), defaultValues })
  const handle = useWatch({ control: form.control, name: "handle" })

  // Debounced availability check while typing a handle (the saved handle is always fine).
  const normalized = (handle ?? "").trim().toLowerCase()
  const shouldCheck = normalized.length >= 3 && normalized !== savedHandle
  useEffect(() => {
    if (!shouldCheck) return
    const timer = setTimeout(async () => {
      const result = await checkHandle({ handle: normalized })
      if (result.ok)
        setHandleCheck({ handle: normalized, available: result.data.available, message: result.data.reason })
    }, 400)
    return () => clearTimeout(timer)
  }, [normalized, shouldCheck])
  const handleStatus: { state: "idle" | "checking" | "available" | "taken"; message?: string } = !shouldCheck
    ? { state: "idle" }
    : handleCheck?.handle !== normalized
      ? { state: "checking" }
      : handleCheck.available
        ? { state: "available" }
        : { state: "taken", message: handleCheck.message ?? "Not available" }

  async function onSubmit(values: BasicsInput) {
    setError(null)
    const result = await action(values)
    if (!result.ok) {
      setError(result.error)
      for (const [key, messages] of Object.entries(result.fieldErrors ?? {})) {
        if (messages?.[0]) form.setError(key as keyof BasicsFormInput, { message: messages[0] })
      }
      return
    }
    onSaved(result.data)
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup className="gap-5">
        <FormError message={error} />
        <TextField
          control={form.control}
          name="fullName"
          label="Full name"
          autoComplete="name"
          onBlur={(event) => {
            if (!form.getValues("handle") && event.target.value.trim()) {
              form.setValue("handle", suggestHandle(event.target.value), { shouldValidate: true })
            }
          }}
        />
        <Controller
          control={form.control}
          name="handle"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid || handleStatus.state === "taken"}>
              <FieldLabel htmlFor="handle">Handle</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>@</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  {...field}
                  id="handle"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  onChange={(e) => field.onChange(e.target.value.toLowerCase().replace(/\s+/g, "-"))}
                  aria-invalid={fieldState.invalid || handleStatus.state === "taken"}
                />
                <InputGroupAddon align="inline-end">
                  {handleStatus.state === "checking" ? <Spinner /> : null}
                  {handleStatus.state === "available" ? (
                    <LuCheck className="text-emerald-600" aria-label="Available" />
                  ) : null}
                  {handleStatus.state === "taken" ? <LuX className="text-destructive" aria-label="Taken" /> : null}
                </InputGroupAddon>
              </InputGroup>
              <FieldDescription>Your public profile link: /players/{field.value || "your-handle"}</FieldDescription>
              <FieldError
                errors={[
                  fieldState.error,
                  handleStatus.state === "taken" ? { message: handleStatus.message } : undefined,
                ]}
              />
            </Field>
          )}
        />
        <TextField
          control={form.control}
          name="birthDate"
          label="Birth date"
          type="date"
          autoComplete="bday"
          description="Your age shows on your card. You must be 13 or older."
        />
        <TextField
          control={form.control}
          name="hometown"
          label="Hometown or neighborhood (optional)"
          autoComplete="address-level2"
          placeholder="e.g. East Side"
        />
        <TextField
          control={form.control}
          name="phone"
          label="Phone (optional)"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          description="Only admins see this, in case they need to reach you on game day."
        />
        <SubmitButton
          pending={form.formState.isSubmitting}
          pendingLabel="Saving…"
          size="lg"
          className="w-full sm:w-auto sm:self-end"
        >
          {submitLabel}
        </SubmitButton>
      </FieldGroup>
    </form>
  )
}
