"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { LuArrowRightLeft, LuSearch } from "react-icons/lu"
import { toast } from "sonner"

import { FormError } from "@/components/forms/form-status"
import { HostAvatar } from "@/components/hosts/host-avatar"
import { VerifiedMark } from "@/components/hosts/host-standing"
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
import { Field, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { manageTournamentPath } from "@/lib/hosts/paths"
import { findHostsToMoveTo } from "@/server/actions/admin-hosts"
import { moveTournament } from "@/server/actions/tournaments"
import type { HostOption } from "@/server/queries/admin-hosts"

/**
 * Moves a tournament that hasn't finished to another host, picked by name or
 * handle. `follow`: open the tournament under its new host afterwards (for
 * pages under the old host's workspace).
 */
export function MoveTournamentButton({
  tournament,
  currentHost,
  follow = false,
}: {
  tournament: { id: string; name: string; paid: boolean }
  currentHost: { id: string; name: string }
  follow?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<{ q: string; hosts: HostOption[] } | null>(null)
  const [selected, setSelected] = useState<HostOption | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [searching, startSearch] = useTransition()
  const [moving, startMove] = useTransition()
  const q = query.trim()

  useEffect(() => {
    if (!open) return
    // Debounced; only the newest answer is shown. With nothing typed, the first few hosts (Baseline's own first).
    const timer = setTimeout(
      () => {
        startSearch(async () => {
          const result = await findHostsToMoveTo({ q, exclude: currentHost.id })
          if (result.ok) setResults({ q, hosts: result.data })
        })
      },
      q ? 250 : 0
    )
    return () => clearTimeout(timer)
  }, [q, open, currentHost.id])
  const hosts = results?.q === q ? results.hosts : []

  function reset() {
    setQuery("")
    setResults(null)
    setSelected(null)
    setError(null)
  }

  function move() {
    if (!selected) return
    setError(null)
    startMove(async () => {
      const result = await moveTournament({ tournamentId: tournament.id, hostId: selected.id })
      if (!result.ok) return void setError(result.error)
      toast.success(`${result.data.name} moved to ${result.data.host.name}`)
      setOpen(false)
      reset()
      if (follow) router.push(manageTournamentPath(result.data.host.handle, tournament.id, "settings"))
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (moving) return
        setOpen(next)
        if (!next) reset()
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <LuArrowRightLeft data-icon="inline-start" aria-hidden /> Move
        <span className="sr-only"> {tournament.name}</span>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Move {tournament.name}</DialogTitle>
          <DialogDescription>
            {tournament.paid
              ? `It has an entry fee, so it can only move to Baseline's own host (players pay Baseline).`
              : `From ${currentHost.name} to another host, which runs it from then on. Its players stay registered, and the new host's team is emailed.`}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <FormError message={error} />
          {selected ? (
            <div className="flex items-center gap-3 rounded-lg border p-2.5">
              <HostAvatar host={selected} size="md" />
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <span className="truncate">{selected.name}</span>
                  {selected.verified ? <VerifiedMark /> : null}
                </span>
                <span className="truncate text-xs text-muted-foreground">{selected.handle}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setSelected(null)} disabled={moving}>
                Change
              </Button>
            </div>
          ) : (
            <Field>
              <FieldLabel htmlFor="move-host-search">New host</FieldLabel>
              <InputGroup>
                <InputGroupAddon>{searching ? <Spinner /> : <LuSearch aria-hidden />}</InputGroupAddon>
                <InputGroupInput
                  id="move-host-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name or handle"
                  autoComplete="off"
                  autoFocus
                />
              </InputGroup>
              <ul className="mt-1 flex max-h-64 flex-col overflow-y-auto rounded-lg border" aria-label="Hosts found">
                {!hosts.length ? (
                  <li className="p-3 text-sm text-muted-foreground">
                    {searching || results?.q !== q ? "Searching…" : "No active hosts found."}
                  </li>
                ) : null}
                {hosts.map((host) => (
                  <li key={host.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(host)}
                      className="flex w-full items-center gap-2.5 p-2 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
                    >
                      <HostAvatar host={host} />
                      <span className="truncate text-sm">{host.name}</span>
                      {host.verified ? <VerifiedMark /> : null}
                      <span className="ml-auto truncate text-xs text-muted-foreground">{host.handle}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Field>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={moving}>
            Cancel
          </Button>
          <Button onClick={move} disabled={!selected || moving}>
            {moving ? <Spinner data-icon="inline-start" /> : <LuArrowRightLeft data-icon="inline-start" aria-hidden />}
            Move tournament
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
