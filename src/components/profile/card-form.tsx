"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { LuCheck } from "react-icons/lu"

import { TextField } from "@/components/forms/fields"
import { FormError, SubmitButton } from "@/components/forms/form-status"
import { PlayerCard } from "@/components/player-card/player-card"
import { PlayerCardTilt } from "@/components/player-card/player-card-tilt"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import type { PlayerCardData } from "@/lib/players/card"
import { CARD_THEME_TOKENS } from "@/lib/players/card-themes"
import { CARD_THEMES, cardSchema, type CardFormInput, type CardInput } from "@/lib/players/profile-input"
import { cn } from "@/lib/utils"
import { saveCard } from "@/server/actions/profile"

export function CardForm({
  card,
  onSaved,
  submitLabel = "Save card",
}: {
  card: PlayerCardData
  onSaved: (result: { handle: string }) => void
  submitLabel?: string
}) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm<CardFormInput, unknown, CardInput>({
    resolver: zodResolver(cardSchema),
    defaultValues: { nickname: card.nickname ?? "", bio: card.bio ?? "", cardTheme: card.theme },
  })
  const [nickname, bio, theme] = useWatch({ control: form.control, name: ["nickname", "bio", "cardTheme"] })
  const preview: PlayerCardData = { ...card, nickname: nickname?.trim() || null, bio: bio?.trim() || null, theme }

  async function onSubmit(values: CardInput) {
    setError(null)
    const result = await saveCard(values)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onSaved(result.data)
  }

  return (
    <div className="grid items-start gap-8 md:grid-cols-[minmax(0,22rem)_1fr]">
      <div className="mx-auto w-full max-w-[20rem] md:sticky md:top-20">
        <PlayerCardTilt>
          <PlayerCard player={preview} preload />
        </PlayerCardTilt>
      </div>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <FieldGroup className="gap-6">
          <FormError message={error} />
          <TextField
            control={form.control}
            name="nickname"
            label="Nickname or tagline"
            placeholder="e.g. The Wall"
            maxLength={24}
            description="Shown above your name on your card and profile."
          />
          <Controller
            control={form.control}
            name="bio"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="bio">Short bio</FieldLabel>
                <Textarea
                  id="bio"
                  {...field}
                  value={field.value ?? ""}
                  maxLength={160}
                  rows={3}
                  placeholder="Lefty with a quick first step. Will talk trash, will shake hands after."
                  aria-invalid={fieldState.invalid}
                />
                <FieldDescription className="flex justify-between">
                  <span>A line or two about your game.</span>
                  <span className="tabular-nums">{(field.value ?? "").length}/160</span>
                </FieldDescription>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
          <Controller
            control={form.control}
            name="cardTheme"
            render={({ field }) => (
              <FieldSet>
                <FieldLegend variant="label">Card style</FieldLegend>
                <div role="radiogroup" aria-label="Card style" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {CARD_THEMES.map((key) => {
                    const meta = CARD_THEME_TOKENS[key]
                    const selected = field.value === key
                    return (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => field.onChange(key)}
                        className={cn(
                          "flex flex-col items-center gap-1.5 rounded-lg border p-2 text-xs font-medium transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50",
                          selected && "border-primary ring-1 ring-primary"
                        )}
                      >
                        <span
                          className="relative flex h-10 w-full items-center justify-center rounded-md"
                          style={{ background: meta.swatch }}
                        >
                          {selected ? (
                            <span className="flex size-5 items-center justify-center rounded-full bg-white text-neutral-900 shadow">
                              <LuCheck className="size-3.5" aria-hidden />
                            </span>
                          ) : null}
                        </span>
                        {meta.label}
                      </button>
                    )
                  })}
                </div>
              </FieldSet>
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
    </div>
  )
}
