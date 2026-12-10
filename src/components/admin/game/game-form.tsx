"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState, type ReactNode } from "react"
import { Controller, useFieldArray, useForm, useWatch, type Control } from "react-hook-form"
import { LuArrowDown, LuArrowUp, LuPlus, LuTrash2 } from "react-icons/lu"
import { toast } from "sonner"

import { TextField } from "@/components/forms/fields"
import { FormError, SubmitButton } from "@/components/forms/form-status"
import { TagInput } from "@/components/forms/tag-input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS, type AttributeKey } from "@/lib/game/config"
import { gameInputSchema, type GameFormInput, type GameInput } from "@/lib/game/game-input"
import type { FieldErrors } from "@/server/errors"
import { updateGame } from "@/server/actions/game"

type GameControl = Control<GameFormInput, unknown, GameInput>

// Keys only need to be unique within the form (crypto.randomUUID needs HTTPS, which local network testing lacks).
let newFormatCount = 0
const newFormatKey = () => `new-format-${++newFormatCount}`

const IMPORTANCE = ["Ignored", "Minor", "Some", "Important", "Very important", "Critical"]

const ATTRIBUTE_HELP: Record<AttributeKey, string> = {
  skill: "The NTRP rating players pick on their profile (admins can correct it).",
  experience: "Years since the player's debut year. Early years count most.",
}

/** Tennis settings: who can play, formats, court surfaces, ratings, matchmaking and playing hands. */
export function GameForm({ defaultValues }: { defaultValues: GameFormInput }) {
  const [error, setError] = useState<string | null>(null)
  const form = useForm<GameFormInput, unknown, GameInput>({
    resolver: zodResolver(gameInputSchema),
    defaultValues,
  })
  const { control } = form

  function applyServerErrors(fieldErrors?: FieldErrors) {
    for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
      if (messages?.[0]) form.setError(key as keyof GameFormInput, { message: messages[0] })
    }
  }

  /** A removed format can't stay selected in any court surface. */
  function forgetFormat(key: string) {
    form.getValues("modes").forEach((mode, index) => {
      if (mode.formatKeys.includes(key)) {
        form.setValue(
          `modes.${index}.formatKeys`,
          mode.formatKeys.filter((k) => k !== key),
          { shouldDirty: true, shouldValidate: form.formState.isSubmitted }
        )
      }
    })
  }

  async function onSubmit(values: GameInput) {
    setError(null)
    const result = await updateGame(values)
    if (!result.ok) {
      setError(result.error)
      applyServerErrors(result.fieldErrors)
      return
    }
    toast.success("Game settings saved")
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <FormError message={error} />

      <Section title="Players" description="Who can register for tournaments.">
        <FieldGroup className="grid gap-5 md:grid-cols-2">
          <TextField
            control={control}
            name="minAge"
            label="Minimum age"
            type="number"
            inputMode="numeric"
            min={13}
            max={99}
            description="Players younger than this can't register."
          />
        </FieldGroup>
      </Section>

      <FormatsSection control={control} onRemove={forgetFormat} />

      <ModesSection control={control} />

      <RanksSection control={control} />

      <Section
        title="Matchmaking"
        description="How much rating and experience count when seeding brackets and balancing teams. Real match results blend in automatically as players compete."
      >
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
          {ATTRIBUTE_KEYS.map((key) => (
            <Controller
              key={key}
              control={control}
              name={`matchmaking.weights.${key}`}
              render={({ field }) => (
                <Field>
                  <div className="flex items-center justify-between gap-3">
                    <FieldLabel>{ATTRIBUTE_LABELS[key]}</FieldLabel>
                    <Badge variant={field.value ? "secondary" : "outline"} className="tabular-nums">
                      {field.value} · {IMPORTANCE[field.value]}
                    </Badge>
                  </div>
                  <Slider
                    min={0}
                    max={5}
                    step={1}
                    value={field.value}
                    onValueChange={(v) => field.onChange(Array.isArray(v) ? v[0] : v)}
                    aria-label={`${ATTRIBUTE_LABELS[key]} importance`}
                    className="py-2"
                  />
                  <FieldDescription>{ATTRIBUTE_HELP[key]}</FieldDescription>
                </Field>
              )}
            />
          ))}
        </div>
      </Section>

      <Section title="Playing hands" description="Players pick one on their profile and player card.">
        <Controller
          control={control}
          name="positions"
          render={({ field }) => (
            <TagInput
              id="positions"
              value={field.value}
              onChange={field.onChange}
              placeholder="e.g. Right-handed, then press Enter"
            />
          )}
        />
      </Section>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 -mx-1 flex justify-end rounded-xl border bg-background/90 p-2 shadow-sm backdrop-blur md:bottom-4">
        <SubmitButton pending={form.formState.isSubmitting} pendingLabel="Saving…" size="lg">
          Save changes
        </SubmitButton>
      </div>
    </form>
  )
}

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card className="[--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function FormatsSection({ control, onRemove }: { control: GameControl; onRemove: (key: string) => void }) {
  const { fields, append, remove } = useFieldArray({ control, name: "formats" })
  const formats = useWatch({ control, name: "formats" })

  return (
    <Section
      title="Formats"
      description="Players per side, e.g. 1v1 or 5v5. Formats tournaments use are switched off instead of removed."
    >
      <ul className="flex flex-col gap-3">
        {fields.map((item, index) => {
          const teamSize = Number(formats?.[index]?.teamSize ?? 1)
          return (
            <li key={item.id} className="rounded-lg border p-3">
              <div className="grid grid-cols-[1fr_6rem_auto] items-start gap-3">
                <Controller
                  control={control}
                  name={`formats.${index}.name`}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={`format-name-${index}`}>Name</FieldLabel>
                      <Input
                        id={`format-name-${index}`}
                        {...field}
                        placeholder="3v3"
                        aria-invalid={fieldState.invalid}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Controller
                  control={control}
                  name={`formats.${index}.teamSize`}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={`format-size-${index}`}>Per side</FieldLabel>
                      <Input
                        id={`format-size-${index}`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={20}
                        value={String(field.value ?? "")}
                        onChange={(e) => field.onChange(e.target.value === "" ? "" : e.target.valueAsNumber)}
                        aria-invalid={fieldState.invalid}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-6 text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    const key = formats?.[index]?.key
                    remove(index)
                    if (key) onRemove(key)
                  }}
                  disabled={fields.length === 1}
                  aria-label="Remove format"
                >
                  <LuTrash2 aria-hidden />
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
                <InlineSwitch control={control} name={`formats.${index}.active`} label="Active" />
                {teamSize > 1 ? (
                  <>
                    <InlineSwitch control={control} name={`formats.${index}.allowTeams`} label="Pre-made teams" />
                    <InlineSwitch control={control} name={`formats.${index}.allowSolo`} label="Solo sign-ups" />
                  </>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
      <Button
        type="button"
        variant="outline"
        className="mt-3"
        onClick={() =>
          append({
            key: newFormatKey(),
            name: "",
            teamSize: 1,
            allowSolo: true,
            allowTeams: true,
            active: true,
          })
        }
      >
        <LuPlus aria-hidden /> Add format
      </Button>
    </Section>
  )
}

function ModesSection({ control }: { control: GameControl }) {
  const { fields, append, remove } = useFieldArray({ control, name: "modes" })
  const formats = useWatch({ control, name: "formats" }) ?? []

  return (
    <Section
      title="Court surfaces"
      description="Optional. Court surfaces, like Hard, Clay or Grass. Each tournament picks one of the surfaces its format is played on."
    >
      {fields.length ? (
        <ul className="flex flex-col gap-3">
          {fields.map((item, index) => (
            <li key={item.id} className="rounded-lg border p-3">
              <div className="flex items-start gap-3">
                <div className="grid flex-1 gap-3 md:grid-cols-[minmax(0,14rem)_1fr]">
                  <Controller
                    control={control}
                    name={`modes.${index}.name`}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor={`mode-name-${index}`}>Name</FieldLabel>
                        <Input
                          id={`mode-name-${index}`}
                          {...field}
                          placeholder="e.g. Clay"
                          maxLength={30}
                          aria-invalid={fieldState.invalid}
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                  <Controller
                    control={control}
                    name={`modes.${index}.description`}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor={`mode-description-${index}`}>Description (optional)</FieldLabel>
                        <Input
                          id={`mode-description-${index}`}
                          {...field}
                          value={field.value ?? ""}
                          placeholder="One line for players"
                          maxLength={80}
                          aria-invalid={fieldState.invalid}
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-6 text-muted-foreground hover:text-destructive"
                  onClick={() => remove(index)}
                  aria-label="Remove mode"
                >
                  <LuTrash2 aria-hidden />
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <Controller
                  control={control}
                  name={`modes.${index}.formatKeys`}
                  render={({ field, fieldState }) => (
                    <div role="group" aria-labelledby={`mode-formats-${index}`} className="flex flex-col gap-1.5">
                      <span id={`mode-formats-${index}`} className="text-sm font-medium">
                        Played in
                      </span>
                      <ToggleGroup
                        multiple
                        value={field.value ?? []}
                        onValueChange={(next) =>
                          // Keep the formats' order, whatever order they were tapped in.
                          field.onChange(formats.map((f) => f.key).filter((key) => next.includes(key)))
                        }
                        variant="outline"
                        size="sm"
                        spacing={1.5}
                        className="flex-wrap"
                        aria-invalid={fieldState.invalid}
                      >
                        {formats.map((format, formatIndex) => (
                          <ToggleGroupItem
                            key={format.key}
                            value={format.key}
                            className="px-3 data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground"
                          >
                            {format.name.trim() || `Format ${formatIndex + 1}`}
                          </ToggleGroupItem>
                        ))}
                      </ToggleGroup>
                      <FieldError errors={[fieldState.error]} className="text-xs" />
                    </div>
                  )}
                />
                <InlineSwitch control={control} name={`modes.${index}.active`} label="Active" />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          No court surfaces. Tournaments just pick a format.
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        className="mt-3"
        onClick={() =>
          append({ name: "", description: "", active: true, formatKeys: formats.map((format) => format.key) })
        }
        disabled={fields.length >= 12}
      >
        <LuPlus aria-hidden /> Add mode
      </Button>
    </Section>
  )
}

function InlineSwitch({
  control,
  name,
  label,
}: {
  control: GameControl
  name: `formats.${number}.${"active" | "allowTeams" | "allowSolo"}` | `modes.${number}.active`
  label: string
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <div className="flex flex-col gap-1">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={Boolean(field.value)} onCheckedChange={field.onChange} size="sm" />
            {label}
          </label>
          <FieldError errors={[fieldState.error]} className="text-xs" />
        </div>
      )}
    />
  )
}

function RanksSection({ control }: { control: GameControl }) {
  const { fields, append, remove, move } = useFieldArray({ control, name: "skillLevels" })
  return (
    <Section
      title="Ratings"
      description="Lowest to highest. Players pick theirs on their profile; admins can correct it later."
    >
      <ol className="flex flex-col gap-2">
        {fields.map((item, index) => (
          <li key={item.id} className="flex items-start gap-2">
            <span className="mt-2 w-6 shrink-0 text-right text-sm text-muted-foreground tabular-nums md:mt-1.5">
              {index + 1}
            </span>
            <Controller
              control={control}
              name={`skillLevels.${index}.label`}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid} className="flex-1">
                  <Input {...field} aria-label={`Rating ${index + 1}`} aria-invalid={fieldState.invalid} />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => move(index, index - 1)}
              disabled={index === 0}
              aria-label="Move up"
            >
              <LuArrowUp aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => move(index, index + 1)}
              disabled={index === fields.length - 1}
              aria-label="Move down"
            >
              <LuArrowDown aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-destructive"
              onClick={() => remove(index)}
              disabled={fields.length <= 2}
              aria-label="Remove rating"
            >
              <LuTrash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      <Button type="button" variant="outline" className="mt-3" onClick={() => append({ label: "" })}>
        <LuPlus aria-hidden /> Add rating
      </Button>
    </Section>
  )
}
