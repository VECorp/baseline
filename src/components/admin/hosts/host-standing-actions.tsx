"use client"

import { useState, useTransition } from "react"
import { LuBadgeCheck, LuBadgeX, LuBan, LuCirclePlay } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { pluralize } from "@/lib/format"
import { reinstateHost, suspendHost, verifyHost } from "@/server/actions/admin-hosts"

/** What an admin can do about a host's standing: verify it (or take that back), suspend it, reinstate it. */
export function HostStandingActions({
  host,
  activeStrikes,
  hostingOpen,
}: {
  host: { id: string; name: string; status: "active" | "paused" | "suspended"; verified: boolean }
  activeStrikes: number
  hostingOpen: boolean
}) {
  const [verifying, startVerify] = useTransition()
  const [reason, setReason] = useState("")

  function verify() {
    startVerify(async () => {
      const result = await verifyHost({ hostId: host.id, verified: true })
      if (!result.ok) toast.error(result.error)
      else toast.success(`${host.name} is verified`)
    })
  }

  return (
    <div className="flex flex-wrap gap-2">
      {host.verified ? (
        <ConfirmDialog
          trigger={
            <Button variant="outline">
              <LuBadgeX data-icon="inline-start" aria-hidden /> Remove verification
            </Button>
          }
          title={`Take away ${host.name}'s verified badge?`}
          description={
            hostingOpen
              ? "Its page loses the badge. Its owners are told."
              : "Its page loses the badge, and while hosting is invite-only it can't create or publish new tournaments. Its owners are told."
          }
          confirmLabel="Remove verification"
          onConfirm={async () => {
            const result = await verifyHost({ hostId: host.id, verified: false })
            if (!result.ok) return result
            toast.success(`${host.name} is no longer verified`)
            return { ok: true }
          }}
        />
      ) : (
        <Button variant="outline" onClick={verify} disabled={verifying}>
          {verifying ? <Spinner data-icon="inline-start" /> : <LuBadgeCheck data-icon="inline-start" aria-hidden />}
          Verify
        </Button>
      )}

      {host.status !== "active" ? (
        <ConfirmDialog
          trigger={
            <Button>
              <LuCirclePlay data-icon="inline-start" aria-hidden /> Reinstate
            </Button>
          }
          title={`Reinstate ${host.name}?`}
          description={
            host.status === "paused"
              ? activeStrikes
                ? `It can create and publish tournaments again. Its ${pluralize(activeStrikes, "strike")} still count until they expire or you void them, so one more pauses it again.`
                : "It can create and publish tournaments again."
              : "Its team can open the workspace and run its tournaments again. Everyone on it is told."
          }
          confirmLabel="Reinstate"
          onConfirm={async () => {
            const result = await reinstateHost({ hostId: host.id })
            if (!result.ok) return result
            toast.success(`${host.name} is active again`)
            return { ok: true }
          }}
        />
      ) : null}

      {host.status !== "suspended" ? (
        <ConfirmDialog
          trigger={
            <Button variant="destructive">
              <LuBan data-icon="inline-start" aria-hidden /> Suspend
            </Button>
          }
          title={`Suspend ${host.name}?`}
          description="Its team can't open the workspace until you reinstate it, and Baseline runs its tournaments in the meantime. Everyone on the team is emailed your reason."
          confirmLabel="Suspend"
          destructive
          confirmDisabled={reason.trim().length < 3}
          onOpenChange={(open) => {
            if (!open) setReason("")
          }}
          onConfirm={async () => {
            const result = await suspendHost({ hostId: host.id, reason })
            if (!result.ok) return result
            toast.success(`${host.name} is suspended`)
            return { ok: true }
          }}
        >
          <Field>
            <FieldLabel htmlFor="suspend-reason">Why</FieldLabel>
            <Textarea
              id="suspend-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="e.g. Players paid for prizes that were never delivered."
            />
            <FieldDescription>The host&apos;s team sees this.</FieldDescription>
          </Field>
        </ConfirmDialog>
      ) : null}
    </div>
  )
}
