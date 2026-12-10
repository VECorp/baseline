"use client"

import { useState, useTransition } from "react"
import { LuCalendarClock } from "react-icons/lu"
import { toast } from "sonner"

import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { utcToLocalInput } from "@/lib/time"
import { autoScheduleDivision } from "@/server/actions/brackets"

const QUARTER_HOUR = 15 * 60 * 1000

export function AutoScheduleDialog({
  divisionId,
  startsAt,
  timezone,
}: {
  divisionId: string
  startsAt: string
  timezone: string
}) {
  const [open, setOpen] = useState(false)
  const [start, setStart] = useState("")
  const [minutes, setMinutes] = useState("30")
  const [courts, setCourts] = useState("2")
  const [label, setLabel] = useState("Lobby")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit() {
    setError(null)
    startTransition(async () => {
      const result = await autoScheduleDivision({
        divisionId,
        start,
        minutesPerMatch: Number(minutes),
        courts: Number(courts),
        courtLabel: label,
      })
      if (!result.ok) return setError(result.error)
      toast.success(`Scheduled ${result.data.scheduled} matches`)
      setOpen(false)
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        // Once the event is underway, schedule what's left from now (next quarter hour), not from the start.
        if (next) {
          const from = Math.max(new Date(startsAt).getTime(), Math.ceil(Date.now() / QUARTER_HOUR) * QUARTER_HOUR)
          setStart(utcToLocalInput(new Date(from), timezone))
        }
        setOpen(next)
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>
        <LuCalendarClock data-icon="inline-start" aria-hidden /> Auto-schedule
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Schedule matches</DialogTitle>
          <DialogDescription>
            Fills your lobbies round by round. Each round starts when the previous one is done. You can adjust any match
            afterwards.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          <FormError message={error} />
          <Field>
            <FieldLabel htmlFor="as-start">First match</FieldLabel>
            <Input id="as-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field>
              <FieldLabel htmlFor="as-minutes">Minutes each</FieldLabel>
              <Input
                id="as-minutes"
                type="number"
                inputMode="numeric"
                min={5}
                max={240}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="as-courts">Lobbies</FieldLabel>
              <Input
                id="as-courts"
                type="number"
                inputMode="numeric"
                min={1}
                max={32}
                value={courts}
                onChange={(e) => setCourts(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="as-label">Label</FieldLabel>
              <Input id="as-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={20} />
            </Field>
          </div>
          <FieldDescription>Matches will show as e.g. &ldquo;{label || "Lobby"} 1&rdquo;.</FieldDescription>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending || !start}>
            {pending ? <Spinner data-icon="inline-start" /> : null}
            Schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
