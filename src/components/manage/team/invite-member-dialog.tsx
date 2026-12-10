"use client"

import { useState, useTransition } from "react"
import { LuSend, LuUserPlus } from "react-icons/lu"
import { toast } from "sonner"

import { FormError } from "@/components/forms/form-status"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { PlayerSearch } from "@/components/players/player-search"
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { HOST_ROLES, ROLE_DESCRIPTION, ROLE_LABEL, type HostRoleName } from "@/lib/hosts/input"
import { inviteToTeam } from "@/server/actions/hosts"
import type { PlayerOption } from "@/server/queries/players"

/** Invites a player to the team with a role; they join once they accept. */
export function InviteMemberDialog({ hostId, hostName }: { hostId: string; hostName: string }) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<PlayerOption | null>(null)
  const [role, setRole] = useState<HostRoleName>("cohost")
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function reset() {
    setSelected(null)
    setRole("cohost")
    setError(null)
  }

  function send() {
    if (!selected) return
    setError(null)
    start(async () => {
      const result = await inviteToTeam({ hostId, handle: selected.handle, role })
      if (!result.ok) return void setError(result.error)
      toast.success(`Invite sent to ${result.data.name}`)
      setOpen(false)
      reset()
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setOpen(next)
        if (!next) reset()
      }}
    >
      <DialogTrigger render={<Button />}>
        <LuUserPlus data-icon="inline-start" aria-hidden /> Invite to team
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite to the team</DialogTitle>
          <DialogDescription>
            They get an email and a notification, and join {hostName} once they accept.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormError message={error} />
          {selected ? (
            <div className="flex items-center gap-3 rounded-lg border p-2.5">
              <PlayerAvatar name={selected.fullName} photoUrl={selected.photoUrl} className="size-9" />
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="truncate text-sm font-medium">{selected.fullName}</span>
                <span className="truncate text-xs text-muted-foreground">@{selected.handle}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setSelected(null)} disabled={pending}>
                Change
              </Button>
            </div>
          ) : (
            <PlayerSearch id="invite-member-search" label="Player" autoFocus onSelect={setSelected} />
          )}
          <Field>
            <FieldLabel htmlFor="invite-member-role">Role</FieldLabel>
            <NativeSelect
              id="invite-member-role"
              value={role}
              onChange={(e) => setRole(e.target.value as HostRoleName)}
            >
              {HOST_ROLES.map((r) => (
                <NativeSelectOption key={r} value={r}>
                  {ROLE_LABEL[r]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription>{ROLE_DESCRIPTION[role]}</FieldDescription>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={send} disabled={!selected || pending}>
            {pending ? <Spinner data-icon="inline-start" /> : <LuSend data-icon="inline-start" aria-hidden />}
            Send invite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
