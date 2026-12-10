"use client"

import { useState } from "react"
import { LuBan, LuCircleCheck } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { BAN_LENGTH_LABEL, BAN_LENGTHS, type BanLength } from "@/lib/players/ban"
import { banUser, unbanUser } from "@/server/actions/admin-users"

/** For the super admin: bans an account (with a reason and how long), or lifts a ban. */
export function BanActions({ userId, name, banned }: { userId: string; name: string; banned: boolean }) {
  const [reason, setReason] = useState("")
  const [length, setLength] = useState<BanLength>("7d")

  if (banned) {
    return (
      <ConfirmDialog
        trigger={
          <Button variant="outline">
            <LuCircleCheck data-icon="inline-start" aria-hidden /> Unban
          </Button>
        }
        title={`Unban ${name}?`}
        description="They can sign in again right away, and their profile is back on the site."
        confirmLabel="Unban"
        onConfirm={async () => {
          const result = await unbanUser({ userId })
          if (!result.ok) return result
          toast.success(`${name} is unbanned`)
          return { ok: true }
        }}
      />
    )
  }

  return (
    <ConfirmDialog
      trigger={
        <Button variant="destructive">
          <LuBan data-icon="inline-start" aria-hidden /> Ban
        </Button>
      }
      title={`Ban ${name}?`}
      description="They're signed out everywhere and can't sign in until the ban ends. Their profile disappears from the site; their past matches stay. Tournaments they're registered for keep them until you refund or remove them there."
      confirmLabel="Ban"
      destructive
      confirmDisabled={reason.trim().length < 3}
      onOpenChange={(open) => {
        if (!open) {
          setReason("")
          setLength("7d")
        }
      }}
      onConfirm={async () => {
        const result = await banUser({ userId, reason, length })
        if (!result.ok) return result
        toast.success(`${name} is banned`)
        return { ok: true }
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="ban-length">For</FieldLabel>
          <NativeSelect id="ban-length" value={length} onChange={(e) => setLength(e.target.value as BanLength)}>
            {(Object.keys(BAN_LENGTHS) as BanLength[]).map((key) => (
              <NativeSelectOption key={key} value={key}>
                {BAN_LENGTH_LABEL[key]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field>
          <FieldLabel htmlFor="ban-reason">Why</FieldLabel>
          <Textarea
            id="ban-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="e.g. Played on someone else's account."
          />
          <FieldDescription>They see this when they try to sign in.</FieldDescription>
        </Field>
      </FieldGroup>
    </ConfirmDialog>
  )
}
