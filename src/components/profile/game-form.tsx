"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { Controller, useForm } from "react-hook-form"
import { LuLock } from "react-icons/lu"

import { FormError, SubmitButton } from "@/components/forms/form-status"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  FIRST_DEBUT_YEAR,
  gameProfileSchema,
  type GameProfileFormInput,
  type GameProfileInput,
} from "@/lib/players/profile-input"
import { BACKHANDS } from "@/lib/game/tennis"
import { saveGameProfile } from "@/server/actions/profile"

const PRESSED = "px-3.5 data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground"

/** A toggle group can't take focus itself: react-hook-form focuses its first option instead. */
function focusFirstOption(ref: (instance: { focus: () => void } | null) => void) {
  return (group: HTMLDivElement | null) =>
    ref(group && { focus: () => group.querySelector<HTMLElement>("button")?.focus() })
}

/** Whether the player can change their rating. */
export type GameRatingProps = {
  /** An admin set the rating, so the player can't change it. */
  ratingLocked?: boolean
}

/** The player's tennis details: rating, hand, backhand and the year they started playing. */
export function GameForm({
  ratings,
  hands,
  defaultValues,
  ratingLocked = false,
  birthYear,
  currentYear,
  onSaved,
  submitLabel = "Save",
}: {
  /** NTRP ratings, lowest first. */
  ratings: { id: string; label: string }[]
  hands: string[]
  defaultValues: GameProfileFormInput
  birthYear: number
  currentYear: number
  onSaved: () => void
  submitLabel?: string
} & GameRatingProps) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm<GameProfileFormInput, unknown, GameProfileInput>({
    resolver: zodResolver(gameProfileSchema),
    defaultValues,
  })
  const firstYear = Math.max(birthYear, FIRST_DEBUT_YEAR)
  const years = Array.from({ length: Math.max(currentYear - firstYear + 1, 1) }, (_, i) => currentYear - i)
  // A hand admins have since retired stays on offer to players who already have it.
  const savedHand = defaultValues.position
  const handOptions = savedHand && !hands.includes(savedHand) ? [...hands, savedHand] : hands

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
          name="skillLevelId"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel className="flex items-center gap-1.5">
                NTRP rating
                {ratingLocked ? (
                  <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                    <LuLock className="size-3" aria-hidden /> Set by an admin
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
                disabled={ratingLocked}
                aria-label="NTRP rating"
              >
                {ratings.map((rating) => (
                  <ToggleGroupItem key={rating.id} value={rating.id} className={PRESSED}>
                    {rating.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <FieldDescription>
                Your self-rated level, from 2.5 (learning rallies) to 5.0+ (tournament player). Brackets are balanced
                with it.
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
              <FieldLabel>Plays</FieldLabel>
              <ToggleGroup
                ref={focusFirstOption(field.ref)}
                value={field.value ? [field.value] : []}
                onValueChange={(next) => next[0] && field.onChange(next[0])}
                variant="outline"
                spacing={2}
                className="flex-wrap"
                aria-label="Plays"
              >
                {handOptions.map((hand) => (
                  <ToggleGroupItem key={hand} value={hand} className={PRESSED}>
                    {hand}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="backhand"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel>Backhand</FieldLabel>
              <ToggleGroup
                ref={focusFirstOption(field.ref)}
                value={field.value ? [field.value] : []}
                onValueChange={(next) => next[0] && field.onChange(next[0])}
                variant="outline"
                spacing={2}
                className="flex-wrap"
                aria-label="Backhand"
              >
                {BACKHANDS.map((backhand) => (
                  <ToggleGroupItem key={backhand} value={backhand} className={PRESSED}>
                    {backhand}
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
