"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { LuCheck, LuX } from "react-icons/lu"

import { TextareaField, TextField } from "@/components/forms/fields"
import { FormError, SubmitButton } from "@/components/forms/form-status"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import {
  HOST_HANDLE_MIN,
  newHostSchema,
  suggestHostHandle,
  type NewHostFormInput,
  type NewHostInput,
} from "@/lib/hosts/input"
import { manageHostPath } from "@/lib/hosts/paths"
import { checkHostHandle, createHost } from "@/server/actions/hosts"

type HandleCheck = { handle: string; available: boolean; message: string | null }

/** A new host page: its name, the handle it keeps, and a few words about it. */
export function NewHostForm() {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  // The handle follows the name until someone edits it.
  const [handleEdited, setHandleEdited] = useState(false)
  const [check, setCheck] = useState<HandleCheck | null>(null)
  const form = useForm<NewHostFormInput, unknown, NewHostInput>({
    resolver: zodResolver(newHostSchema),
    defaultValues: { name: "", handle: "", bio: "" },
  })
  const [name, rawHandle] = useWatch({ control: form.control, name: ["name", "handle"] })
  const handle = (rawHandle ?? "").trim().toLowerCase()

  useEffect(() => {
    if (!handleEdited) {
      form.setValue("handle", suggestHostHandle(name ?? ""), { shouldValidate: form.formState.isSubmitted })
    }
  }, [name, handleEdited, form])

  const shouldCheck = handle.length >= HOST_HANDLE_MIN
  useEffect(() => {
    if (!shouldCheck) return
    const timer = setTimeout(async () => {
      const result = await checkHostHandle({ handle })
      if (result.ok) setCheck({ handle, available: result.data.available, message: result.data.reason })
    }, 400)
    return () => clearTimeout(timer)
  }, [handle, shouldCheck])
  const status = !shouldCheck ? "idle" : check?.handle !== handle ? "checking" : check.available ? "available" : "taken"

  async function onSubmit(values: NewHostInput) {
    setError(null)
    const result = await createHost(values)
    if (!result.ok) {
      setError(result.error)
      for (const [key, messages] of Object.entries(result.fieldErrors ?? {})) {
        if (messages?.[0]) form.setError(key as keyof NewHostFormInput, { message: messages[0] })
      }
      return
    }
    router.push(manageHostPath(result.data.handle))
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <Card className="[--card-spacing:--spacing(5)]">
        <CardContent>
          <FieldGroup className="gap-5">
            <FormError message={error} />
            <TextField
              control={form.control}
              name="name"
              label="Host name"
              placeholder="e.g. Riverside Tennis Club"
              autoComplete="organization"
            />
            <Controller
              control={form.control}
              name="handle"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || status === "taken"}>
                  <FieldLabel htmlFor="handle">Handle</FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <InputGroupText>/hosts/</InputGroupText>
                    </InputGroupAddon>
                    <InputGroupInput
                      {...field}
                      id="handle"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      onChange={(e) => {
                        setHandleEdited(true)
                        field.onChange(e.target.value.toLowerCase().replace(/[\s_]+/g, "-"))
                      }}
                      aria-invalid={fieldState.invalid || status === "taken"}
                    />
                    <InputGroupAddon align="inline-end">
                      {status === "checking" ? <Spinner /> : null}
                      {status === "available" ? <LuCheck className="text-emerald-600" aria-label="Available" /> : null}
                      {status === "taken" ? <LuX className="text-destructive" aria-label="Taken" /> : null}
                    </InputGroupAddon>
                  </InputGroup>
                  <FieldDescription>
                    Your page&apos;s link. It can&apos;t change later, so pick one you&apos;ll keep.
                  </FieldDescription>
                  <FieldError
                    errors={[
                      fieldState.error,
                      status === "taken" ? { message: check?.message ?? "Not available" } : undefined,
                    ]}
                  />
                </Field>
              )}
            />
            <TextareaField
              control={form.control}
              name="bio"
              label="About (optional)"
              rows={4}
              placeholder="Who you are, where you play, what kind of events you run..."
            />
            <SubmitButton
              pending={form.formState.isSubmitting}
              pendingLabel="Creating…"
              size="lg"
              className="self-start"
            >
              Create host page
            </SubmitButton>
          </FieldGroup>
        </CardContent>
      </Card>
    </form>
  )
}
