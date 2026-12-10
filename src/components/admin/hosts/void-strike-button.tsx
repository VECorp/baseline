"use client"

import { useState } from "react"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { voidStrike } from "@/server/actions/admin-hosts"

/** Voids one strike (it stops counting), with a note for other admins. */
export function VoidStrikeButton({
  strikeId,
  hostName,
  tournamentName,
}: {
  strikeId: string
  hostName: string
  tournamentName: string
}) {
  const [note, setNote] = useState("")
  const id = `void-note-${strikeId}`
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm">
          Void
        </Button>
      }
      title={`Void the strike for ${tournamentName}?`}
      description={`It stops counting against ${hostName}, and its owners and co-hosts are told. If it's paused and this leaves fewer than 2 strikes, it's active again.`}
      confirmLabel="Void strike"
      confirmDisabled={note.trim().length < 3}
      onOpenChange={(open) => {
        if (!open) setNote("")
      }}
      onConfirm={async () => {
        const result = await voidStrike({ strikeId, note })
        if (!result.ok) return result
        toast.success(result.data.reinstated ? `Strike voided. ${hostName} is active again.` : "Strike voided")
        return { ok: true }
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>Why</FieldLabel>
        <Textarea
          id={id}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder="e.g. The game servers went down an hour before. The host told players right away."
        />
        <FieldDescription>Only admins see this.</FieldDescription>
      </Field>
    </ConfirmDialog>
  )
}
