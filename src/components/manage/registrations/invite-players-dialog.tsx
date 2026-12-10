"use client"

import { useState, useTransition } from "react"
import { LuMailPlus, LuSend } from "react-icons/lu"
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
import { Spinner } from "@/components/ui/spinner"
import { pluralize } from "@/lib/format"
import { invitePlayer } from "@/server/actions/roster"
import type { PlayerOption } from "@/server/queries/players"

/** Emails players a link to sign up for the tournament, one at a time. */
export function InvitePlayersDialog({
  tournamentId,
  tournamentName,
  left,
}: {
  tournamentId: string
  tournamentName: string
  /** Invites the host can still send today. */
  left: number
}) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<PlayerOption | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function send() {
    if (!selected) return
    setError(null)
    start(async () => {
      const result = await invitePlayer({ tournamentId, handle: selected.handle })
      if (!result.ok) return void setError(result.error)
      toast.success(`Invite sent to ${result.data.name}`)
      // Ready for the next one.
      setSelected(null)
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setOpen(next)
        if (!next) {
          setSelected(null)
          setError(null)
        }
      }}
    >
      <DialogTrigger render={<Button />}>
        <LuMailPlus data-icon="inline-start" aria-hidden /> Invite players
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite players</DialogTitle>
          <DialogDescription>
            We email them a link to sign up for {tournamentName}. They register themselves, like anyone else.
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
            <PlayerSearch
              id="invite-player-search"
              label="Player"
              autoFocus
              onSelect={(player) => {
                setError(null)
                setSelected(player)
              }}
            />
          )}
          <p className="text-xs text-muted-foreground">
            {left > 0
              ? `You can send ${pluralize(left, "more invite")} today.`
              : "You've sent today's invites. You can send more tomorrow."}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Done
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
