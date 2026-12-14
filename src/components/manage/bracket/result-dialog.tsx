"use client"

import { useState, useTransition } from "react"
import { LuTriangleAlert } from "react-icons/lu"
import { toast } from "sonner"

import { FormError } from "@/components/forms/form-status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { MatchKey, Score } from "@/engine"
import type { BracketEntryView, MatchView } from "@/lib/brackets/view-model"
import { pluralize } from "@/lib/format"
import { utcToLocalInput } from "@/lib/time"
import { cn } from "@/lib/utils"
import { previewResult, saveResult, scheduleMatch } from "@/server/actions/brackets"
import { UmpirePanel } from "./umpire-panel"

type ResultType = "played" | "forfeit" | "dq"

export function ResultDialog({
  match,
  entries,
  divisionId,
  revision,
  timezone,
  canSchedule,
  onOpenChange,
}: {
  match: MatchView | null
  entries: Record<string, BracketEntryView>
  divisionId: string
  revision: number
  timezone: string
  /** Setting times and courts runs the tournament; scorekeepers only enter results. */
  canSchedule: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={match !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {match ? (
          <ResultForm
            key={`${match.key}-${revision}`}
            match={match}
            entries={entries}
            divisionId={divisionId}
            revision={revision}
            timezone={timezone}
            canSchedule={canSchedule}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ResultForm({
  match,
  entries,
  divisionId,
  revision,
  timezone,
  canSchedule,
  onDone,
}: {
  match: MatchView
  entries: Record<string, BracketEntryView>
  divisionId: string
  revision: number
  timezone: string
  canSchedule: boolean
  onDone: () => void
}) {
  const [a, b] = match.sides.map((s) => (s.entryId ? entries[s.entryId] : null))
  const ready = Boolean(a && b)
  const existing = match.status === "completed" && match.winnerEntryId !== null
  const [winner, setWinner] = useState<string | null>(match.winnerEntryId)
  const [type, setType] = useState<ResultType>(
    match.resultType === "walkover" || !match.resultType ? "played" : match.resultType
  )
  // Sets won by each side in the match.
  const [games, setGames] = useState<[string, string]>(
    match.score ? [String(match.score.a), String(match.score.b)] : ["", ""]
  )
  // A correction that clears later results is saved in two steps: preview, then confirm.
  const [preview, setPreview] = useState<{ forInput: string; invalidates: { key: MatchKey; label: string }[] } | null>(
    null
  )
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [when, setWhen] = useState(match.scheduledAt ? utcToLocalInput(new Date(match.scheduledAt), timezone) : "")
  const [court, setCourt] = useState(match.court ?? "")

  function buildScore(): Score | undefined {
    if (type !== "played" || (games[0] === "" && games[1] === "")) return undefined
    return { mode: "series", a: Number(games[0]), b: Number(games[1]) }
  }

  const input = winner ? { winner, type, score: buildScore() } : null
  const inputKey = JSON.stringify(input)
  // Only valid while the form still matches what was previewed.
  const confirming =
    preview && preview.invalidates.length && (preview.forInput === inputKey || preview.forInput === "null")
      ? preview
      : null

  function save(clear = false) {
    setError(null)
    const payload = clear ? null : input
    const payloadKey = JSON.stringify(payload)
    startTransition(async () => {
      let confirm: MatchKey[] = []
      if (existing) {
        if (preview?.forInput === payloadKey) {
          confirm = preview.invalidates.map((i) => i.key)
        } else {
          const check = await previewResult({ divisionId, matchKey: match.key as MatchKey, input: payload })
          if (!check.ok) return setError(check.error)
          if (check.data.invalidates.length)
            return setPreview({ forInput: payloadKey, invalidates: check.data.invalidates })
        }
      }
      const result = await saveResult({
        divisionId,
        matchKey: match.key as MatchKey,
        revision,
        input: payload,
        confirmInvalidate: confirm,
      })
      if (!result.ok) {
        setPreview(null)
        return setError(result.error)
      }
      toast.success(clear ? `${match.label} result cleared` : `${match.label} result saved`)
      onDone()
    })
  }

  function saveSchedule() {
    setError(null)
    startTransition(async () => {
      const result = await scheduleMatch({ matchId: match.id, scheduledAt: when || null, court: court || null })
      if (!result.ok) return setError(result.error)
      toast.success(`${match.label} schedule saved`)
      onDone()
    })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{match.label}</DialogTitle>
        <DialogDescription>
          {a?.name ?? "TBD"} vs {b?.name ?? "TBD"}
        </DialogDescription>
      </DialogHeader>
      <Tabs defaultValue={ready ? "result" : canSchedule ? "schedule" : "umpire"}>
        <TabsList className="w-full">
          <TabsTrigger value="result" disabled={!ready}>
            Result
          </TabsTrigger>
          {canSchedule ? <TabsTrigger value="schedule">Time & court</TabsTrigger> : null}
          <TabsTrigger value="umpire">Umpire</TabsTrigger>
        </TabsList>
        <TabsContent value="result" className="pt-3">
          <FieldGroup className="gap-4">
            <FormError message={error} />
            <FieldSet>
              <FieldLegend variant="label">Winner</FieldLegend>
              <RadioGroup
                value={winner ?? ""}
                onValueChange={(value) => setWinner(value as string)}
                className="grid grid-cols-2 gap-2"
              >
                {[a, b].map((entry) =>
                  entry ? (
                    <FieldLabel key={entry.id} htmlFor={`winner-${entry.id}`}>
                      <Field orientation="horizontal">
                        <FieldContent className="min-w-0">
                          <FieldTitle className="block truncate">{entry.name}</FieldTitle>
                          {entry.seed ? <FieldDescription>Seed {entry.seed}</FieldDescription> : null}
                        </FieldContent>
                        <RadioGroupItem value={entry.id} id={`winner-${entry.id}`} />
                      </Field>
                    </FieldLabel>
                  ) : null
                )}
              </RadioGroup>
            </FieldSet>
            <Field>
              <FieldLabel>How it ended</FieldLabel>
              <ToggleGroup
                value={[type]}
                onValueChange={(v) => v[0] && setType(v[0] as ResultType)}
                variant="outline"
                spacing={0}
                className="w-full"
              >
                {(
                  [
                    ["played", "Played"],
                    ["forfeit", "Forfeit / no-show"],
                    ["dq", "DQ"],
                  ] as const
                ).map(([value, label]) => (
                  <ToggleGroupItem
                    key={value}
                    value={value}
                    className="flex-1 data-pressed:bg-primary data-pressed:text-primary-foreground"
                  >
                    {label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>

            {type === "played" ? (
              <FieldSet>
                <FieldLegend variant="label">Sets won</FieldLegend>
                <div className="grid grid-cols-2 gap-3">
                  {[a, b].map((entry, i) => (
                    <Field key={i}>
                      <FieldLabel htmlFor={`pts-${i}`} className="truncate font-normal text-muted-foreground">
                        {entry?.name ?? "TBD"}
                      </FieldLabel>
                      <Input
                        id={`pts-${i}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={99}
                        value={games[i]}
                        onChange={(e) => setGames((g) => (i === 0 ? [e.target.value, g[1]] : [g[0], e.target.value]))}
                      />
                    </Field>
                  ))}
                </div>
              </FieldSet>
            ) : null}

            {confirming ? (
              <Alert variant="destructive">
                <LuTriangleAlert aria-hidden />
                <AlertDescription>
                  {confirming.forInput === "null" ? "Clearing this result" : "This changes the winner, which"} also
                  clears {pluralize(confirming.invalidates.length, "later result")}:{" "}
                  {confirming.invalidates.map((i) => i.label).join(", ")}. They&apos;re kept in the activity log.
                </AlertDescription>
              </Alert>
            ) : null}
          </FieldGroup>
          <DialogFooter className="mt-5">
            {existing ? (
              <Button
                variant={confirming?.forInput === "null" ? "destructive" : "ghost"}
                className={cn("sm:mr-auto", confirming?.forInput !== "null" && "text-muted-foreground")}
                onClick={() => save(true)}
                disabled={pending}
              >
                {confirming?.forInput === "null" ? "Confirm and clear" : "Clear result"}
              </Button>
            ) : null}
            <Button
              variant={confirming && confirming.forInput !== "null" ? "destructive" : "default"}
              onClick={() => save()}
              disabled={pending || !winner}
            >
              {pending ? <Spinner data-icon="inline-start" /> : null}
              {!existing
                ? "Save result"
                : confirming && confirming.forInput !== "null"
                  ? "Confirm correction"
                  : "Save correction"}
            </Button>
          </DialogFooter>
        </TabsContent>
        {canSchedule ? (
          <TabsContent value="schedule" className="pt-3">
            <FieldGroup className="gap-4">
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="when">Start time</FieldLabel>
                  <Input id="when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="court">Court</FieldLabel>
                  <Input
                    id="court"
                    value={court}
                    onChange={(e) => setCourt(e.target.value)}
                    placeholder="Court 1"
                    maxLength={40}
                  />
                </Field>
              </div>
            </FieldGroup>
            <DialogFooter className="mt-5">
              <Button onClick={saveSchedule} disabled={pending}>
                {pending ? <Spinner data-icon="inline-start" /> : null}
                Save time & court
              </Button>
            </DialogFooter>
          </TabsContent>
        ) : null}
        <TabsContent value="umpire" className="pt-3">
          <UmpirePanel match={match} />
        </TabsContent>
      </Tabs>
    </>
  )
}
