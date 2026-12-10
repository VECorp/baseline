"use client"

import { LuUserMinus } from "react-icons/lu"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { adminRefundRegistration } from "@/server/actions/roster"

/**
 * Takes a free entry out (there's nothing to refund): their spot opens, and goes
 * to the next person on the wait list. Paid entries are refunded instead.
 */
export function RemoveEntryButton({ registrationId, name }: { registrationId: string; name: string }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm">
          <LuUserMinus data-icon="inline-start" aria-hidden /> Remove
        </Button>
      }
      title={`Remove ${name}?`}
      description="Their spot opens up and goes to the next person on the wait list, if there is one. They come out of the bracket if they're in it."
      confirmLabel="Remove"
      destructive
      successMessage={`${name} is removed. Their spot is open again.`}
      onConfirm={() => adminRefundRegistration({ registrationId })}
    />
  )
}
