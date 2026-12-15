"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { DISTANCES, PLAY_TYPES, SLOTS, type PlayType, type Slot } from "@/lib/partners/options"
import { cn } from "@/lib/utils"
import { saveMyListing } from "@/server/actions/partners"

export type ListingDefaults = {
  zip: string
  travelMiles: number
  slots: Slot[]
  playTypes: PlayType[]
  note: string
  active: boolean
}

function Chips<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Record<K, string>
  value: K[]
  onChange: (next: K[]) => void
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {(Object.entries(options) as [K, string][]).map(([key, text]) => {
          const on = value.includes(key)
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== key) : [...value, key])}
              className={cn(
                "h-11 rounded-full border px-4 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                on && "border-foreground bg-foreground text-background hover:bg-foreground"
              )}
            >
              {text}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

/** Where, when and what someone wants to play, so nearby players can find them. */
export function ListingForm({ defaults, exists }: { defaults: ListingDefaults; exists: boolean }) {
  const router = useRouter()
  const [form, setForm] = useState(defaults)
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({})
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const set = <K extends keyof ListingDefaults>(key: K, value: ListingDefaults[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const result = await saveMyListing(form)
      if (!result.ok) {
        // Say what's wrong where they're looking, not just "fix the fields".
        const first = result.fieldErrors ? Object.values(result.fieldErrors).flat()[0] : undefined
        setError(first ?? result.error)
        setErrors(result.fieldErrors ?? {})
        return
      }
      setError(null)
      setErrors({})
      toast.success(form.active ? "You're listed. Nearby players can find you." : "Your listing is hidden.")
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6 rounded-lg border bg-card p-4 shadow-xs sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="listing-zip">Your ZIP code</Label>
          <Input
            id="listing-zip"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={5}
            value={form.zip}
            onChange={(e) => set("zip", e.target.value.replace(/\D/g, ""))}
            aria-invalid={Boolean(errors.zip)}
            className="h-11 tabular-nums"
          />
          <p className="text-xs text-muted-foreground">
            Others only see roughly how far away you are, never your ZIP code.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="listing-miles">How far you&apos;ll go</Label>
          <NativeSelect
            id="listing-miles"
            value={String(form.travelMiles)}
            onChange={(e) => set("travelMiles", Number(e.target.value))}
            className="h-11 w-full"
          >
            {DISTANCES.map((d) => (
              <NativeSelectOption key={d} value={String(d)}>
                Up to {d} miles
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      <Chips
        label="What you want to play"
        options={PLAY_TYPES}
        value={form.playTypes}
        onChange={(v) => set("playTypes", v)}
      />
      {errors.playTypes ? <p className="-mt-4 text-sm text-destructive">{errors.playTypes[0]}</p> : null}
      <Chips label="When you can play" options={SLOTS} value={form.slots} onChange={(v) => set("slots", v)} />
      {errors.slots ? <p className="-mt-4 text-sm text-destructive">{errors.slots[0]}</p> : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="listing-note">A line about you (optional)</Label>
        <Textarea
          id="listing-note"
          value={form.note}
          maxLength={200}
          placeholder="Consistent baseliner, happy to rally or play sets. Usually at the park courts."
          onChange={(e) => set("note", e.target.value)}
        />
      </div>
      <Label className="flex items-center justify-between gap-3 font-normal">
        <span>
          <span className="block font-medium">Show me in Find a partner</span>
          <span className="block text-sm text-muted-foreground">Turn it off any time to stop new requests.</span>
        </span>
        <Switch checked={form.active} onCheckedChange={(v) => set("active", v)} />
      </Label>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" size="lg" className="h-11" disabled={pending}>
          {pending ? "Saving" : exists ? "Save" : "List me"}
        </Button>
      </div>
    </form>
  )
}
