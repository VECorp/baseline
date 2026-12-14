"use client"

import { useEffect, useState, useTransition } from "react"
import { LuSearch, LuUserPlus } from "react-icons/lu"
import { toast } from "sonner"

import { FormError } from "@/components/forms/form-status"
import { PlayerAvatar } from "@/components/player/player-avatar"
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { MANUAL_METHODS, METHOD_LABEL, type PaymentMethod } from "@/lib/payments/manual"
import { cn } from "@/lib/utils"
import { adminAddRegistration, adminSearchPlayers } from "@/server/actions/roster"

type Player = { userId: string; fullName: string; handle: string; photoUrl: string | null; email: string }

/** Add a player who paid you directly (cash, Zelle, Venmo, Cash App or PayPal), or comp them. */
export function AddPlayerDialog({
  tournamentId,
  feeCents,
  teams,
  paidAllowed,
}: {
  tournamentId: string
  feeCents: number
  teams: { id: string; name: string }[]
  /** Paid entries need a paid tournament and a way to pay that's on; otherwise players are added free. */
  paidAllowed: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<Player[]>([])
  const [selected, setSelected] = useState<Player | null>(null)
  const [source, setSource] = useState<"offline" | "comp">(paidAllowed ? "offline" : "comp")
  const [method, setMethod] = useState<PaymentMethod>("cash")
  const [amount, setAmount] = useState((feeCents / 100).toFixed(2))
  const [teamId, setTeamId] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [searching, startSearch] = useTransition()
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (query.trim().length < 2) return
    const timer = setTimeout(() => {
      startSearch(async () => {
        const result = await adminSearchPlayers({ q: query })
        if (result.ok) setResults(result.data)
      })
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  function reset() {
    setQuery("")
    setResults([])
    setSelected(null)
    setError(null)
  }

  function submit() {
    if (!selected) return
    setError(null)
    startTransition(async () => {
      const result = await adminAddRegistration({
        tournamentId,
        userId: selected.userId,
        source,
        amountCents: source === "comp" ? 0 : Math.round(Number(amount) * 100),
        method,
        teamId: teamId || null,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      toast.success(`${selected.fullName} added`)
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
      <DialogTrigger render={<Button variant="outline" />}>
        <LuUserPlus data-icon="inline-start" aria-hidden /> Add player
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a player</DialogTitle>
          <DialogDescription>
            For someone who paid you directly (cash, Zelle, Venmo, Cash App or PayPal), or who plays for free. They need
            a complete player profile.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          <FormError message={error} />
          {selected ? (
            <div className="flex items-center gap-3 rounded-lg border p-2.5">
              <PlayerAvatar name={selected.fullName} photoUrl={selected.photoUrl} className="size-9" />
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="truncate text-sm font-medium">{selected.fullName}</span>
                <span className="truncate text-xs text-muted-foreground">{selected.email}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
                Change
              </Button>
            </div>
          ) : (
            <Field>
              <FieldLabel htmlFor="add-player-search">Player</FieldLabel>
              <InputGroup>
                <InputGroupAddon>{searching ? <Spinner /> : <LuSearch aria-hidden />}</InputGroupAddon>
                <InputGroupInput
                  id="add-player-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name, handle or email"
                  autoFocus
                />
              </InputGroup>
              {query.trim().length >= 2 ? (
                <ul className="mt-1 flex max-h-56 flex-col overflow-y-auto rounded-lg border">
                  {results.length === 0 && !searching ? (
                    <li className="p-3 text-sm text-muted-foreground">No players found.</li>
                  ) : null}
                  {results.map((p) => (
                    <li key={p.userId}>
                      <button
                        type="button"
                        onClick={() => setSelected(p)}
                        className="flex w-full items-center gap-2.5 p-2 text-left transition-colors hover:bg-muted/60"
                      >
                        <PlayerAvatar name={p.fullName} photoUrl={p.photoUrl} className="size-7" />
                        <span className="truncate text-sm">{p.fullName}</span>
                        <span className="ml-auto truncate text-xs text-muted-foreground">@{p.handle}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Field>
          )}
          {paidAllowed ? (
            <Field>
              <FieldLabel>Payment</FieldLabel>
              <ToggleGroup
                value={[source]}
                onValueChange={(v) => v[0] && setSource(v[0] as "offline" | "comp")}
                variant="outline"
                spacing={0}
              >
                <ToggleGroupItem
                  value="offline"
                  className="px-3 data-pressed:bg-primary data-pressed:text-primary-foreground"
                >
                  Paid
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="comp"
                  className="px-3 data-pressed:bg-primary data-pressed:text-primary-foreground"
                >
                  Comp (free)
                </ToggleGroupItem>
              </ToggleGroup>
            </Field>
          ) : null}
          <div className={cn("grid gap-4", teams.length ? "sm:grid-cols-2" : "")}>
            {source === "offline" ? (
              <Field>
                <FieldLabel htmlFor="add-player-amount">Amount paid</FieldLabel>
                <InputGroup>
                  <InputGroupAddon>
                    <InputGroupText>$</InputGroupText>
                  </InputGroupAddon>
                  <InputGroupInput
                    id="add-player-amount"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min={0}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </InputGroup>
              </Field>
            ) : null}
            {source === "offline" ? (
              <Field>
                <FieldLabel>Paid with</FieldLabel>
                <ToggleGroup
                  value={[method]}
                  onValueChange={(v) => v[0] && setMethod(v[0] as PaymentMethod)}
                  variant="outline"
                  spacing={1}
                  className="flex-wrap"
                  aria-label="Paid with"
                >
                  {(["cash", ...MANUAL_METHODS] as const).map((m) => (
                    <ToggleGroupItem
                      key={m}
                      value={m}
                      className="px-3 data-pressed:bg-primary data-pressed:text-primary-foreground"
                    >
                      {METHOD_LABEL[m]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>
            ) : null}
            {teams.length ? (
              <Field>
                <FieldLabel htmlFor="add-player-team">Team</FieldLabel>
                <NativeSelect id="add-player-team" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                  <NativeSelectOption value="">Solo</NativeSelectOption>
                  {teams.map((t) => (
                    <NativeSelectOption key={t.id} value={t.id}>
                      {t.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            ) : null}
          </div>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending || !selected}>
            {pending ? <Spinner data-icon="inline-start" /> : null}
            Add player
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
