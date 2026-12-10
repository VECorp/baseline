"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"

import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { updateTimezone } from "@/server/actions/settings"

export type ZoneGroup = { region: string; zones: { value: string; label: string }[] }

/** `groups` come from the server, so the list matches what the server accepts (and hydrates cleanly). */
export function TimezoneForm({ current, groups }: { current: string; groups: ZoneGroup[] }) {
  const [zone, setZone] = useState(current)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        setError(null)
        startTransition(async () => {
          const result = await updateTimezone({ timezone: zone })
          if (!result.ok) return setError(result.error)
          toast.success(`Times now show in ${zone.replaceAll("_", " ")}`)
        })
      }}
    >
      <FormError message={error} />
      <Field>
        <FieldLabel htmlFor="timezone">Time zone</FieldLabel>
        <NativeSelect
          id="timezone"
          value={zone}
          onChange={(e) => setZone(e.target.value)}
          className="w-full sm:max-w-sm"
        >
          {groups.map(({ region, zones }) => (
            <NativeSelectOptGroup key={region} label={region}>
              {zones.map((z) => (
                <NativeSelectOption key={z.value} value={z.value}>
                  {z.label}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          ))}
        </NativeSelect>
        <FieldDescription>
          Every date and time on Baseline is shown in this zone, and admins enter tournament times in it. Times already set
          keep their moment and simply display in the new zone.
        </FieldDescription>
      </Field>
      <div>
        <Button type="submit" disabled={pending || zone === current}>
          {pending ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </div>
    </form>
  )
}
