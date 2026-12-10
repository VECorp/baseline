"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Spinner } from "@/components/ui/spinner"
import { updateHostingSettings } from "@/server/actions/settings"

const CHOICES = [
  {
    value: "closed",
    title: "Hosts Baseline sets up",
    description:
      "Only admins create host pages. Hosts you verify run tournaments; unverified ones can't add new tournaments.",
  },
  {
    value: "open",
    title: "Anyone with a confirmed email",
    description: "Players can create a host page and run free tournaments right away, verified or not.",
  },
] as const

/** Who can host: only the hosts admins set up, or anyone with a confirmed email. */
export function HostingSettingsForm({ current }: { current: { open: boolean } }) {
  const [saved, setSaved] = useState(current.open)
  const [open, setOpen] = useState(current.open)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function save() {
    setError(null)
    startTransition(async () => {
      const result = await updateHostingSettings({ open })
      if (!result.ok) return void setError(result.error)
      setSaved(result.data.open)
      toast.success(result.data.open ? "Anyone with a confirmed email can host" : "Only hosts you set up can host")
    })
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <FormError message={error} />
      <RadioGroup
        value={open ? "open" : "closed"}
        onValueChange={(value) => setOpen(value === "open")}
        className="grid gap-3"
        aria-label="Who can host"
      >
        {CHOICES.map((choice) => (
          <FieldLabel key={choice.value} htmlFor={`hosting-${choice.value}`}>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>{choice.title}</FieldTitle>
                <FieldDescription>{choice.description}</FieldDescription>
              </FieldContent>
              <RadioGroupItem value={choice.value} id={`hosting-${choice.value}`} />
            </Field>
          </FieldLabel>
        ))}
      </RadioGroup>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-pretty text-muted-foreground">
          Hosts already on Baseline keep their pages and tournaments either way.
        </p>
        <Button type="submit" disabled={pending || open === saved} className="self-start sm:self-auto">
          {pending ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </div>
    </form>
  )
}
