"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { LuLock } from "react-icons/lu"

import { FormError, SubmitButton } from "@/components/forms/form-status"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  FIRST_DEBUT_YEAR,
  gameProfileSchema,
  type GameProfileFormInput,
  type GameProfileInput,
} from "@/lib/players/profile-input"
import { saveGameProfile } from "@/server/actions/profile"

const PRESSED = "px-3.5 data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground"

/** A toggle group can't take focus itself: react-hook-form focuses its first option instead. */
function focusFirstOption(ref: (instance: { focus: () => void } | null) => void) {
  return (group: HTMLDivElement | null) =>
    ref(group && { focus: () => group.querySelector<HTMLElement>("button")?.focus() })
}

/** Who sets the player's rank, and how the rank picker explains it. */
export type GameRankProps = {
  /** Who sets their rank: them, an admin (locked), or Riot (their Solo/Duo rank, locked). */
  rankSource?: "player" | "admin" | "riot"
  /** Their Solo/Duo rank as Riot words it, e.g. "Emerald III", when it comes from Riot. */
  riotRank?: string | null
  /** Riot's API is set up, so a Solo/Duo rank will replace the one they pick. */
  riotEnabled?: boolean
}

/** The player's League of Legends details: rank, main role and the year they started playing. */
export function GameForm({
  ranks,
  roles,
  defaultValues,
  rankSource = "player",
  riotRank = null,
  riotEnabled = false,
  birthYear,
  currentYear,
  onSaved,
  submitLabel = "Save",
}: {
  /** Ranked tiers, lowest first. */
  ranks: { id: string; label: string }[]
  roles: string[]
  defaultValues: GameProfileFormInput
  birthYear: number
  currentYear: number
  onSaved: () => void
  submitLabel?: string
} & GameRankProps) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm<GameProfileFormInput, unknown, GameProfileInput>({
    resolver: zodResolver(gameProfileSchema),
    defaultValues,
  })
  const firstYear = Math.max(birthYear, FIRST_DEBUT_YEAR)
  const years = Array.from({ length: Math.max(currentYear - firstYear + 1, 1) }, (_, i) => currentYear - i)
  // A role admins have since retired stays on offer to players who already have it.
  const savedRole = defaultValues.position
  const roleOptions = savedRole && !roles.includes(savedRole) ? [...roles, savedRole] : roles

  async function onSubmit(input: GameProfileInput) {
    setError(null)
    const result = await saveGameProfile(input)
    if (!result.ok) {
      setError(result.error)
      for (const [key, messages] of Object.entries(result.fieldErrors ?? {})) {
        if (messages?.[0]) form.setError(key as keyof GameProfileFormInput, { message: messages[0] })
      }
      return
    }
    onSaved()
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup className="gap-6">
        <FormError message={error} />
        <Controller
          control={form.control}
          name="riotId"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="riotId">Riot ID</FieldLabel>
              <Input
                {...field}
                id="riotId"
                className="sm:max-w-80"
                placeholder="GameName#TAG"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={fieldState.invalid}
              />
              <FieldDescription>
                Hosts use it to invite you to the lobby. Find it in your League client.
              </FieldDescription>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="skillLevelId"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel className="flex items-center gap-1.5">
                Rank
                {rankSource !== "player" ? (
                  <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                    <LuLock className="size-3" aria-hidden />{" "}
                    {rankSource === "admin" ? "Set by an admin" : `From Riot: ${riotRank ?? "Solo/Duo"}`}
                  </span>
                ) : null}
              </FieldLabel>
              <ToggleGroup
                ref={focusFirstOption(field.ref)}
                value={field.value ? [field.value] : []}
                onValueChange={(next) => next[0] && field.onChange(next[0])}
                variant="outline"
                spacing={2}
                className="flex-wrap"
                disabled={rankSource !== "player"}
                aria-label="Rank"
              >
                {ranks.map((rank) => (
                  <ToggleGroupItem key={rank.id} value={rank.id} className={PRESSED}>
                    {rank.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <FieldDescription>
                {rankSource === "riot"
                  ? "Your Solo/Duo rank, straight from Riot. It updates by itself. Brackets are balanced with it."
                  : riotEnabled && rankSource === "player"
                    ? "Your highest solo queue rank. Once you save, your Solo/Duo rank from Riot replaces it if you have one."
                    : "Your highest solo queue rank this season or last. Brackets are balanced with it."}
              </FieldDescription>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="position"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>Main role</FieldLabel>
              <ToggleGroup
                ref={focusFirstOption(field.ref)}
                value={field.value ? [field.value] : []}
                onValueChange={(next) => next[0] && field.onChange(next[0])}
                variant="outline"
                spacing={2}
                className="flex-wrap"
                aria-label="Main role"
              >
                {roleOptions.map((role) => (
                  <ToggleGroupItem key={role} value={role} className={PRESSED}>
                    {role}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="debutYear"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="sm:max-w-56">
              <FieldLabel htmlFor="debutYear">Started playing in</FieldLabel>
              <NativeSelect
                ref={field.ref}
                id="debutYear"
                value={field.value === undefined || field.value === null ? "" : String(field.value)}
                onChange={(e) => field.onChange(e.target.value === "" ? "" : Number(e.target.value))}
                onBlur={field.onBlur}
                aria-invalid={fieldState.invalid}
                className="w-full"
              >
                <NativeSelectOption value="">Pick a year</NativeSelectOption>
                {years.map((year) => (
                  <NativeSelectOption key={year} value={String(year)}>
                    {year}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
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
