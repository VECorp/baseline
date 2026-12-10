"use client"

import { useState } from "react"
import { LuCheck, LuX } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { resolveReport } from "@/server/actions/reports"

/** Dismiss or uphold a player's report. Upholding gives the host a strike, unless it has one for this tournament. */
export function ResolveReportButtons({
  reportId,
  tournamentName,
  host,
  struck,
}: {
  reportId: string
  tournamentName: string
  host: { name: string; official: boolean }
  /** The host already has a strike for this tournament from another report. */
  struck: boolean
}) {
  const [note, setNote] = useState("")
  const strikes = !host.official && !struck
  const clear = (open: boolean) => {
    if (!open) setNote("")
  }
  const noteField = (id: string, label: string, help: string, placeholder: string) => (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        maxLength={500}
        placeholder={placeholder}
      />
      <FieldDescription>{help}</FieldDescription>
    </Field>
  )

  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmDialog
        trigger={
          <Button variant="outline" size="sm">
            <LuX data-icon="inline-start" aria-hidden /> Dismiss
          </Button>
        }
        title="Dismiss this report?"
        description={`No strike for ${host.name}. The player who reported it hears that you looked into it.`}
        confirmLabel="Dismiss report"
        onOpenChange={clear}
        onConfirm={async () => {
          const result = await resolveReport({ reportId, outcome: "dismissed", note })
          if (!result.ok) return result
          toast.success("Report dismissed")
          return { ok: true }
        }}
      >
        {noteField(
          `dismiss-note-${reportId}`,
          "Note (optional)",
          "Only admins see this.",
          "e.g. The host showed photos of the prizes being handed out."
        )}
      </ConfirmDialog>
      <ConfirmDialog
        trigger={
          <Button size="sm">
            <LuCheck data-icon="inline-start" aria-hidden /> Uphold
          </Button>
        }
        title="Uphold this report?"
        description={
          host.official
            ? "Baseline runs this tournament, so there's no strike. The player hears that you agree."
            : struck
              ? `${host.name} already has a strike for ${tournamentName} from another report, so this doesn't add one. The player hears that you agree.`
              : `${host.name} gets a strike for ${tournamentName}, and its owners and co-hosts are emailed. Two strikes in 12 months pause a host.`
        }
        confirmLabel={strikes ? "Uphold and give a strike" : "Uphold report"}
        destructive={strikes}
        onOpenChange={clear}
        onConfirm={async () => {
          const result = await resolveReport({ reportId, outcome: "upheld", note })
          if (!result.ok) return result
          const strike = result.data.strike
          toast.success(
            strike?.paused
              ? `Report upheld. ${host.name} got a strike and is paused.`
              : strike
                ? `Report upheld. ${host.name} got a strike.`
                : "Report upheld"
          )
          return { ok: true }
        }}
      >
        {strikes
          ? noteField(
              `uphold-note-${reportId}`,
              "Message to the host (optional)",
              "It goes with the strike, in the email to the host's team.",
              "e.g. Winners should get their prizes within a week. Please send the shirts."
            )
          : noteField(
              `uphold-note-${reportId}`,
              "Note (optional)",
              "Only admins see this.",
              "e.g. Refunded the entry fee by PayPal."
            )}
      </ConfirmDialog>
    </div>
  )
}
