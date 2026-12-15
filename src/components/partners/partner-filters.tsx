"use client"

import type { Route } from "next"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { DISTANCES, PLAY_TYPES, SLOTS } from "@/lib/partners/options"
import { cn } from "@/lib/utils"

const AGES = [18, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70]

/** The search's filters, kept in the URL so a search can be shared or reloaded. */
export function PartnerFilters({ levels, defaultZip }: { levels: string[]; defaultZip: string | null }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [zip, setZip] = useState(params.get("zip") ?? defaultZip ?? "")
  const [pending, startTransition] = useTransition()

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    startTransition(() => router.replace(`${pathname}?${next.toString()}` as Route, { scroll: false }))
  }

  const select = (key: string, label: string, options: { value: string; label: string }[], any = "Any") => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={`filter-${key}`} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <NativeSelect
        id={`filter-${key}`}
        value={params.get(key) ?? ""}
        onChange={(e) => set({ [key]: e.target.value || null })}
        className="w-full"
      >
        {any ? <NativeSelectOption value="">{any}</NativeSelectOption> : null}
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  )

  return (
    <div
      className={cn("flex flex-col gap-4 rounded-lg border bg-card p-4 shadow-xs", pending && "opacity-70")}
      aria-busy={pending}
    >
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          set({ zip: zip.trim() === defaultZip ? null : zip.trim() || null })
        }}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Label htmlFor="filter-zip" className="text-xs text-muted-foreground">
            Near ZIP code
          </Label>
          <Input
            id="filter-zip"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={5}
            value={zip}
            placeholder="90210"
            onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))}
            className="tabular-nums"
          />
        </div>
        <div className="flex w-28 flex-col gap-1.5">
          <Label htmlFor="filter-miles" className="text-xs text-muted-foreground">
            Within
          </Label>
          <NativeSelect
            id="filter-miles"
            value={params.get("miles") ?? "25"}
            onChange={(e) => set({ miles: e.target.value === "25" ? null : e.target.value })}
            className="w-full"
          >
            {DISTANCES.map((d) => (
              <NativeSelectOption key={d} value={String(d)}>
                {d} miles
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {select(
          "minAge",
          "Age from",
          AGES.map((a) => ({ value: String(a), label: String(a) }))
        )}
        {select(
          "maxAge",
          "Age to",
          AGES.map((a) => ({ value: String(a), label: String(a) }))
        )}
        {select(
          "minLevel",
          "NTRP from",
          levels.map((l) => ({ value: l, label: l }))
        )}
        {select(
          "maxLevel",
          "NTRP to",
          levels.map((l) => ({ value: l, label: l }))
        )}
        {select(
          "play",
          "To play",
          Object.entries(PLAY_TYPES).map(([value, label]) => ({ value, label }))
        )}
        {select(
          "slot",
          "When",
          Object.entries(SLOTS).map(([value, label]) => ({ value, label })),
          "Any time"
        )}
      </div>
    </div>
  )
}
