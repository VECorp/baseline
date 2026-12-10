"use client"

import { LuEyeOff, LuSend } from "react-icons/lu"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { publishTournament, unpublishTournament } from "@/server/actions/tournaments"

export function PublishButton({ id, name, status }: { id: string; name: string; status: "draft" | "published" }) {
  // Keyed by status: the page refreshes before the dialog closes, and the
  // closing dialog mustn't turn into the other one.
  if (status === "draft") {
    return (
      <ConfirmDialog
        key="publish"
        trigger={
          <Button>
            <LuSend data-icon="inline-start" aria-hidden /> Publish
          </Button>
        }
        title={`Publish ${name}?`}
        description="It becomes visible to everyone and registration opens right away, until the deadline or until it's full."
        confirmLabel="Publish"
        successMessage="Tournament published. Registration is open."
        onConfirm={() => publishTournament({ tournamentId: id })}
      />
    )
  }
  return (
    <ConfirmDialog
      key="unpublish"
      trigger={
        <Button variant="outline">
          <LuEyeOff data-icon="inline-start" aria-hidden /> Unpublish
        </Button>
      }
      title={`Move ${name} back to draft?`}
      description="It disappears from the public site. This is only possible while nobody has registered."
      confirmLabel="Unpublish"
      successMessage="Tournament moved back to draft"
      onConfirm={() => unpublishTournament({ tournamentId: id })}
    />
  )
}
