"use client"

import { useTransition } from "react"
import { LuBadgeCheck, LuBadgeX } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { adminApprovePlayer, adminRevokeApproval } from "@/server/actions/admin-users"

/**
 * For admins: approves a new player's card so they can sign up for tournaments,
 * or takes the approval back.
 */
export function ApprovalActions({ userId, name, approved }: { userId: string; name: string; approved: boolean }) {
  const [pending, startTransition] = useTransition()

  if (approved) {
    return (
      <ConfirmDialog
        trigger={
          <Button variant="outline">
            <LuBadgeX data-icon="inline-start" aria-hidden /> Revoke approval
          </Button>
        }
        title={`Revoke ${name}'s approval?`}
        description="Their card disappears from the player directory and head to head, and they can't sign up for new tournaments until you approve them again. Tournaments they're already in stay as they are."
        confirmLabel="Revoke approval"
        destructive
        successMessage={`${name} is no longer approved`}
        onConfirm={() => adminRevokeApproval({ userId })}
      />
    )
  }

  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await adminApprovePlayer({ userId })
          if (result.ok) toast.success(`${name} is approved`)
          else toast.error(result.error)
        })
      }
    >
      {pending ? <Spinner data-icon="inline-start" /> : <LuBadgeCheck data-icon="inline-start" aria-hidden />}
      Approve player
    </Button>
  )
}
