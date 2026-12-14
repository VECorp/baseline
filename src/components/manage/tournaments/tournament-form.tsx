"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, type ReactNode } from "react"
import { Controller, useFieldArray, useForm, useFormState, useWatch, type Control } from "react-hook-form"
import { LuInfo, LuPlus, LuTrash2, LuTriangleAlert } from "react-icons/lu"
import { toast } from "sonner"

import { TextareaField, TextField } from "@/components/forms/fields"
import { FormError, SubmitButton } from "@/components/forms/form-status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { placeAmounts, playerPrizes, type PlayerPrizeLine } from "@/engine"
import { formatMoney, ordinal } from "@/lib/format"
import { SCORING_FORMATS, SCORING_KEYS, type ScoringFormatKey } from "@/engine/tennis-score"
import { TIERS, tierRange } from "@/lib/rating/tiers"
import { manageTournamentPath } from "@/lib/hosts/paths"
import { defaultModeId } from "@/lib/game/modes"
import { tournamentInputSchema, type TournamentFormInput, type TournamentInput } from "@/lib/tournaments/input"
import { hostCut } from "@/lib/tournaments/host-cut"
import { prizeRuleFor } from "@/lib/tournaments/prizes"
import { cn } from "@/lib/utils"
import type { FieldErrors } from "@/server/errors"
import type { GameOptions } from "@/server/queries/tournaments"
import { createTournament, updateTournament } from "@/server/actions/tournaments"

type FormControl = Control<TournamentFormInput, unknown, TournamentInput>

/**
 * Whether the tournament can charge an entry fee (any host's): "on" when a way
 * to pay is switched on (Zelle, Venmo, Cash App or PayPal under Admin > Settings), otherwise "off".
 */
export type FeesMode = "on" | "off"

export function TournamentForm({
  target,
  defaultValues,
  game,
  locked = false,
  fees,
  admin = false,
  hostShare = false,
}: {
  /** The tournament being edited, or the host a new one is created under. */
  target: { tournamentId: string } | { hostId: string; hostHandle: string }
  defaultValues: TournamentFormInput
  game: GameOptions
  /** Players have registered: format, court surface and fee can't change. */
  locked?: boolean
  fees: FeesMode
  /** A Baseline admin is editing (they can turn payments on in Settings). */
  admin?: boolean
  /** A community host's: half of what the fees leave after prizes is theirs. */
  hostShare?: boolean
}) {
  const router = useRouter()
  const editing = "tournamentId" in target
  const paymentsEnabled = fees === "on"
  const [error, setError] = useState<string | null>(null)
  const form = useForm<TournamentFormInput, unknown, TournamentInput>({
    resolver: zodResolver(tournamentInputSchema),
    defaultValues,
  })
  const { control } = form
  const [formatId, modeId, maxEntries] = useWatch({ control, name: ["formatId", "modeId", "maxEntries"] })
  const format = game.formats.find((f) => f.id === formatId)
  const teamSize = format?.teamSize ?? 1

  function onFormatChange(nextId: string) {
    form.setValue("formatId", nextId, { shouldValidate: true })
    // Keep the chosen mode if it's played in the new format too.
    const mode = game.modes.find((m) => m.id === form.getValues("modeId"))
    if (!mode?.active || !mode.formatIds.includes(nextId)) {
      form.setValue("modeId", defaultModeId(game.modes, nextId), { shouldValidate: form.formState.isSubmitted })
    }
  }

  function applyServerErrors(fieldErrors?: FieldErrors) {
    for (const [key, messages] of Object.entries(fieldErrors ?? {})) {
      if (messages?.[0]) form.setError(key as keyof TournamentFormInput, { message: messages[0] })
    }
  }

  async function onSubmit(values: TournamentInput) {
    setError(null)
    const result =
      "tournamentId" in target
        ? await updateTournament({ tournamentId: target.tournamentId, tournament: values })
        : await createTournament({ hostId: target.hostId, tournament: values })
    if (!result.ok) {
      setError(result.error)
      applyServerErrors(result.fieldErrors)
      window.scrollTo({ top: 0, behavior: "smooth" })
      return
    }
    toast.success(editing ? "Tournament saved" : "Tournament created as a draft")
    if ("hostHandle" in target) router.push(manageTournamentPath(target.hostHandle, result.data.id))
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <FormError message={error} />

      <Section title="Basics">
        <FieldGroup className="grid gap-5 md:grid-cols-2">
          <div className="md:col-span-2">
            <TextField control={control} name="name" label="Tournament name" placeholder="e.g. Friday Night Doubles" />
          </div>
          <Controller
            control={control}
            name="formatId"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="formatId">Format</FieldLabel>
                <NativeSelect
                  id="formatId"
                  value={field.value}
                  onChange={(e) => onFormatChange(e.target.value)}
                  disabled={locked}
                  aria-invalid={fieldState.invalid}
                >
                  <NativeSelectOption value="">Pick a format</NativeSelectOption>
                  {game.formats
                    .filter((f) => f.active || f.id === field.value)
                    .map((f) => (
                      <NativeSelectOption key={f.id} value={f.id}>
                        {f.name}
                        {f.teamSize > 1 ? ` (teams of ${f.teamSize})` : ""}
                      </NativeSelectOption>
                    ))}
                </NativeSelect>
                {locked ? <FieldDescription>Locked because players have registered.</FieldDescription> : null}
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
          {game.modes.some((m) => m.active || m.id === modeId) ? (
            <div className="md:col-span-2">
              <ModeField control={control} game={game} formatId={formatId} locked={locked} />
            </div>
          ) : null}
          <div className="md:col-span-2">
            <TextareaField
              control={control}
              name="description"
              label="Description & rules (optional)"
              rows={4}
              placeholder="Series length, draft rules, check-in time, what to do if someone disconnects..."
            />
          </div>
        </FieldGroup>
      </Section>

      <Section title="When & where" description="Times are in your community's time zone.">
        <FieldGroup className="grid gap-5 md:grid-cols-2">
          <TextField control={control} name="startsAt" label="Starts" type="datetime-local" />
          <TextField
            control={control}
            name="registrationDeadline"
            label="Registration closes"
            type="datetime-local"
            description="Brackets are generated automatically when registration closes."
          />
          <div className="md:col-span-2">
            <TextField
              control={control}
              name="streamUrl"
              label="Stream link (optional)"
              type="url"
              inputMode="url"
              placeholder="e.g. https://discord.gg/... or https://twitch.tv/..."
              description="A Twitch stream or Discord channel where anyone can follow along. Shown to everyone on the tournament page."
            />
          </div>
          <div className="md:col-span-2">
            <TextareaField
              control={control}
              name="venueDetails"
              label="Where to play"
              rows={3}
              placeholder="e.g. Riverside Park courts 3 and 4, 123 Main St. Check in with the host 15 minutes before."
              description="Only registered players see this: on the tournament page, in their registration and in their confirmation email."
            />
          </div>
        </FieldGroup>
      </Section>

      <Section title={paymentsEnabled ? "Entries & entry fee" : "Entries"}>
        <FieldGroup className="grid gap-5 md:grid-cols-2">
          <TextField
            control={control}
            name="maxEntries"
            label={teamSize > 1 ? "Max teams" : "Max players"}
            type="number"
            inputMode="numeric"
            min={2}
            max={256}
            description={
              teamSize > 1 ? `Up to ${Number(maxEntries || 0) * teamSize} players in teams of ${teamSize}.` : undefined
            }
          />
          {paymentsEnabled ? (
            <Controller
              control={control}
              name="entryFee"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="entryFee">Entry fee per player</FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <InputGroupText>$</InputGroupText>
                    </InputGroupAddon>
                    <InputGroupInput
                      id="entryFee"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min={0}
                      value={field.value === undefined || field.value === null ? "" : String(field.value)}
                      onChange={(e) => field.onChange(e.target.value)}
                      disabled={locked}
                      aria-invalid={fieldState.invalid}
                    />
                  </InputGroup>
                  <FieldDescription>
                    {teamSize > 1 ? "A captain can pay for the whole team at once." : "Use 0 for a free tournament."}
                  </FieldDescription>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          ) : (
            <Field>
              <FieldLabel>Entry fee</FieldLabel>
              <p className="flex h-9 items-center rounded-md bg-muted px-3 text-sm font-medium">Free</p>
              <FieldDescription>
                {admin ? (
                  <>
                    To charge an entry fee, turn on Zelle, Venmo, Cash App or PayPal in{" "}
                    <Link href="/admin/settings" className="underline underline-offset-4 hover:text-foreground">
                      Settings
                    </Link>
                    .
                  </>
                ) : (
                  "Entry fees aren't available right now. Check back soon."
                )}
              </FieldDescription>
            </Field>
          )}
        </FieldGroup>
      </Section>

      <PayoutSection control={control} teamSize={teamSize} paymentsEnabled={paymentsEnabled} hostShare={hostShare} />

      <Section title="Bracket">
        <FieldGroup className="grid gap-5 md:grid-cols-2">
          <Controller
            control={control}
            name="thirdPlaceMatch"
            render={({ field }) => (
              <Field orientation="horizontal" className="rounded-lg border p-3">
                <FieldContent>
                  <FieldLabel htmlFor="thirdPlaceMatch">3rd-place match</FieldLabel>
                  <FieldDescription>Semifinal losers play for 3rd. Without it, they tie for 3rd.</FieldDescription>
                </FieldContent>
                <Switch id="thirdPlaceMatch" checked={field.value} onCheckedChange={field.onChange} />
              </Field>
            )}
          />
          <Controller
            control={control}
            name="tier"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="tier">Level</FieldLabel>
                <NativeSelect id="tier" value={field.value} onChange={field.onChange} aria-invalid={fieldState.invalid}>
                  <NativeSelectOption value="open">Open (anyone)</NativeSelectOption>
                  {TIERS.map((tier) => (
                    <NativeSelectOption key={tier.key} value={tier.key}>
                      {tier.name} ({tierRange(tier)})
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldDescription>
                  {field.value === "open"
                    ? "Anyone can sign up, whatever their Baseline Rating."
                    : "Players rated at this level or below can sign up. Stronger players can't."}
                </FieldDescription>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
          <Controller
            control={control}
            name="scoring"
            render={({ field }) => (
              <Field>
                <FieldLabel htmlFor="scoring">Match format</FieldLabel>
                <NativeSelect id="scoring" value={field.value} onChange={field.onChange}>
                  {SCORING_KEYS.map((key) => (
                    <NativeSelectOption key={key} value={key}>
                      {SCORING_FORMATS[key].label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldDescription>{SCORING_FORMATS[field.value as ScoringFormatKey]?.description}</FieldDescription>
              </Field>
            )}
          />
          <Controller
            control={control}
            name="drawMode"
            render={({ field }) => (
              <Field>
                <FieldLabel htmlFor="drawMode">Seeding</FieldLabel>
                <NativeSelect id="drawMode" value={field.value} onChange={field.onChange}>
                  <NativeSelectOption value="tiered">Tiered draw (recommended)</NativeSelectOption>
                  <NativeSelectOption value="strict">Strict seeding</NativeSelectOption>
                </NativeSelect>
                <FieldDescription>
                  {field.value === "tiered"
                    ? "Top seeds stay apart; similar seeds are shuffled so brackets aren't identical every time."
                    : "Seeds placed exactly by strength (1 vs lowest, 2 vs second-lowest...)."}
                </FieldDescription>
              </Field>
            )}
          />
        </FieldGroup>
      </Section>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex items-center justify-between gap-3 rounded-xl border bg-background/90 p-2 pl-4 shadow-sm backdrop-blur md:bottom-4">
        <span className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex">
          {format
            ? [game.name, format.name, game.modes.find((m) => m.id === modeId)?.name].filter(Boolean).join(" · ")
            : "New tournament"}
        </span>
        <SubmitButton pending={form.formState.isSubmitting} pendingLabel="Saving…" size="lg" className="ml-auto">
          {editing ? "Save changes" : "Create draft"}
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

/** Pick a court surface. Modes this format isn't played in stay visible but disabled, saying where they are played. */
function ModeField({
  control,
  game,
  formatId,
  locked,
}: {
  control: FormControl
  game: GameOptions
  formatId: string
  locked: boolean
}) {
  const formatNames = new Map(game.formats.map((f) => [f.id, f.name]))
  return (
    <Controller
      control={control}
      name="modeId"
      render={({ field, fieldState }) => {
        const modes = game.modes.filter((m) => m.active || m.id === field.value)
        const playable = modes.filter((m) => m.formatIds.includes(formatId))
        return (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel id="modeId-label">Court surface</FieldLabel>
            <RadioGroup
              value={field.value ?? ""}
              onValueChange={(value) => field.onChange(value)}
              aria-labelledby="modeId-label"
              aria-invalid={fieldState.invalid}
              className="grid gap-3 sm:grid-cols-2"
            >
              {modes.map((mode) => {
                const available = mode.formatIds.includes(formatId)
                const playedIn = mode.formatIds.flatMap((id) => formatNames.get(id) ?? [])
                const note = available || !playedIn.length ? mode.description : `${playedIn.join(", ")} only`
                return (
                  <FieldLabel key={mode.id} htmlFor={`mode-${mode.id}`}>
                    <Field orientation="horizontal" data-disabled={!available || locked}>
                      <FieldContent>
                        <FieldTitle>{mode.name}</FieldTitle>
                        {note ? <FieldDescription>{note}</FieldDescription> : null}
                      </FieldContent>
                      <RadioGroupItem value={mode.id} id={`mode-${mode.id}`} disabled={!available || locked} />
                    </Field>
                  </FieldLabel>
                )
              })}
            </RadioGroup>
            {locked ? (
              <FieldDescription>Locked because players have registered.</FieldDescription>
            ) : formatId && !playable.length ? (
              <FieldDescription>This format has no court surfaces.</FieldDescription>
            ) : null}
            <FieldError errors={[fieldState.error]} />
          </Field>
        )
      }}
    />
  )
}

function PayoutSection({
  control,
  teamSize,
  paymentsEnabled,
  hostShare,
}: {
  control: FormControl
  teamSize: number
  paymentsEnabled: boolean
  hostShare: boolean
}) {
  const { fields, append, remove } = useFieldArray({ control, name: "payoutPlaces" })
  const [kind, places, entryFee, maxEntries, thirdPlaceMatch, capMultiple] = useWatch({
    control,
    name: ["payoutKind", "payoutPlaces", "entryFee", "maxEntries", "thirdPlaceMatch", "prizeCapMultiple"],
  })
  const values = (places ?? []).map((p) => Number(p?.value) || 0)
  const feeCents = Math.round((Number(entryFee) || 0) * 100)
  const fullPoolCents = feeCents * (Number(maxEntries) || 0) * teamSize
  const cap = Number(capMultiple)
  const rule = prizeRuleFor({
    prizeCapMultiple: Number.isInteger(cap) && cap >= 1 ? cap : null,
    entryFeeCents: feeCents,
  })
  // Paid the way the payouts will be: per player, rounded up to the dollar and capped.
  const shares =
    kind === "percent"
      ? safeShares(() =>
          playerPrizes(
            placeAmounts({ kind: "percent", basisPoints: values.map((v) => Math.round(v * 100)) }, fullPoolCents).map(
              (cents, i) => ({ entryId: String(i), placeFrom: i + 1, placeTo: i + 1, cents })
            ),
            () => teamSize,
            rule,
            fullPoolCents
          )
        )
      : []
  const amounts = kind === "percent" ? shares.map((line) => line.cents) : values.map((v) => Math.round(v * 100))
  const totalPaid = amounts.reduce((sum, a) => sum + a, 0)
  const cut = hostCut(fullPoolCents, totalPaid)
  const percentTotal = values.reduce((sum, v) => sum + v, 0)
  const { errors } = useFormState({ control, name: "payoutPlaces" })
  const listError = errors.payoutPlaces as { message?: string; root?: { message?: string } } | undefined

  return (
    <Section
      title={paymentsEnabled ? "Payouts" : "Prizes"}
      description={
        paymentsEnabled
          ? "Prize money per finishing place."
          : "Prizes you provide, per finishing place. Entry is free, so prizes can't come from entry fees."
      }
    >
      {paymentsEnabled ? (
        <Controller
          control={control}
          name="payoutKind"
          render={({ field }) => (
            <ToggleGroup
              value={[field.value]}
              onValueChange={(next) => next[0] && field.onChange(next[0])}
              variant="outline"
              spacing={0}
              aria-label="Payout type"
            >
              <ToggleGroupItem
                value="fixed"
                className="px-3 data-pressed:bg-primary data-pressed:text-primary-foreground"
              >
                Fixed amounts
              </ToggleGroupItem>
              <ToggleGroupItem
                value="percent"
                className="px-3 data-pressed:bg-primary data-pressed:text-primary-foreground"
              >
                % of entry fees
              </ToggleGroupItem>
            </ToggleGroup>
          )}
        />
      ) : null}

      <ol className={cn("flex flex-col gap-2", fields.length > 0 && "mt-4")}>
        {fields.map((item, index) => (
          <li key={item.id} className="flex items-start gap-2">
            <span className="mt-2 w-10 shrink-0 text-sm font-medium tabular-nums md:mt-1.5">{ordinal(index + 1)}</span>
            <Controller
              control={control}
              name={`payoutPlaces.${index}.value`}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid} className="max-w-48">
                  <InputGroup>
                    {kind === "fixed" ? (
                      <InputGroupAddon>
                        <InputGroupText>$</InputGroupText>
                      </InputGroupAddon>
                    ) : null}
                    <InputGroupInput
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min={0}
                      value={field.value === undefined || field.value === null ? "" : String(field.value)}
                      onChange={(e) => field.onChange(e.target.value)}
                      aria-label={`${ordinal(index + 1)} place ${kind === "fixed" ? "amount" : "percent"}`}
                      aria-invalid={fieldState.invalid}
                    />
                    {kind === "percent" ? (
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>%</InputGroupText>
                      </InputGroupAddon>
                    ) : null}
                  </InputGroup>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            {kind === "percent" ? (
              <span className="mt-2 text-sm text-muted-foreground tabular-nums md:mt-1.5">
                ≈ {formatMoney(amounts[index] ?? 0)}
                {teamSize > 1 && shares[index] ? ` (${formatMoney(shares[index].perPlayerCents)} each)` : ""}
              </span>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ml-auto text-muted-foreground hover:text-destructive"
              onClick={() => remove(index)}
              aria-label={`Remove ${ordinal(index + 1)} place`}
            >
              <LuTrash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      {listError?.message || listError?.root?.message ? (
        <p className="mt-2 text-sm text-destructive">{listError.message ?? listError.root?.message}</p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        // Space it from the list or the payout-type toggle above, when there is one.
        className={cn((fields.length > 0 || paymentsEnabled) && "mt-3")}
        onClick={() => append({ value: 0 })}
        disabled={fields.length >= 16}
      >
        <LuPlus aria-hidden /> Add place
      </Button>

      <div className="mt-5 max-w-md">
        <TextField
          control={control}
          name="prizeNote"
          label="Other prizes (optional)"
          placeholder="e.g. a racket bag each + club membership"
          description="Anything else winners get, shown with the prizes."
        />
      </div>

      {kind === "percent" ? (
        <Controller
          control={control}
          name="prizeCapMultiple"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="mt-5 max-w-md">
              <FieldLabel htmlFor="prizeCapMultiple">Prize cap per player</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="prizeCapMultiple"
                  type="number"
                  inputMode="numeric"
                  step="1"
                  min={1}
                  placeholder="No cap"
                  value={field.value === undefined || field.value === null ? "" : String(field.value)}
                  onChange={(e) => field.onChange(e.target.value)}
                  aria-invalid={fieldState.invalid}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>× entry fee</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              <FieldDescription>
                {rule.capPerPlayerCents !== null
                  ? `Each winner takes at most ${formatMoney(rule.capPerPlayerCents)}. The house keeps the rest.`
                  : "Leave empty for no cap."}
              </FieldDescription>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
      ) : null}

      <div className="mt-5 flex flex-col gap-3 border-t pt-4 text-sm">
        {kind === "percent" ? (
          <p className="text-muted-foreground">
            With a full field the pool is{" "}
            <span className="font-medium text-foreground">{formatMoney(fullPoolCents)}</span>: {percentTotal}% paid out
            ({formatMoney(totalPaid)}),{" "}
            {hostShare ? (
              <>
                and the {formatMoney(cut.leftoverCents)} left is split: {formatMoney(cut.hostCents)} to you,{" "}
                {formatMoney(cut.baselineCents)} to Baseline.
              </>
            ) : (
              <>the house keeps {formatMoney(fullPoolCents - totalPaid)}.</>
            )}{" "}
            Amounts scale with how many actually register.
          </p>
        ) : (
          <p className="text-muted-foreground">
            Total prize money: <span className="font-medium text-foreground">{formatMoney(totalPaid)}</span>
            {fullPoolCents ? ` · entry fees collected if full: ${formatMoney(fullPoolCents)}` : ""}
          </p>
        )}
        {fields.length >= 3 && (values[2] ?? 0) > 0 && !thirdPlaceMatch ? (
          <Alert>
            <LuInfo aria-hidden />
            <AlertDescription>
              3rd place pays, but there&apos;s no 3rd-place match: both semifinal losers will tie for 3rd and split the
              3rd
              {fields.length >= 4 ? " and 4th" : ""} prize{fields.length >= 4 ? "s" : ""}.
            </AlertDescription>
          </Alert>
        ) : null}
        {kind === "fixed" && fullPoolCents > 0 && totalPaid > fullPoolCents ? (
          <Alert>
            <LuTriangleAlert aria-hidden />
            <AlertDescription>
              Prizes add up to more than the entry fees you&apos;d collect even with a full field.
            </AlertDescription>
          </Alert>
        ) : null}
      </div>
    </Section>
  )
}

function safeShares(compute: () => PlayerPrizeLine[]) {
  try {
    return compute()
  } catch {
    return []
  }
}
