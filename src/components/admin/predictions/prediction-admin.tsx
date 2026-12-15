"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition, type ReactElement } from "react"
import { LuPlus } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { SUGGESTED_GRANT } from "@/engine/predictions"
import type { RewardView } from "@/lib/predictions/view"
import { cn } from "@/lib/utils"
import {
  addPredictionMemberAction,
  decideRedemptionAction,
  grantPointsAction,
  removePredictionMemberAction,
  saveRewardAction,
  searchPredictionPeople,
} from "@/server/actions/prediction-club"

type Person = { userId: string; name: string; email: string; photoUrl: string | null }

/** Error text for a dialog, kept on screen until the next try. */
function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  ) : null
}

/** Finds someone and turns predictions on for them, with points to start. */
export function AddMemberButton() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [results, setResults] = useState<Person[]>([])
  const [person, setPerson] = useState<Person | null>(null)
  const [grant, setGrant] = useState(String(SUGGESTED_GRANT))
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  // Searches a moment after they stop typing; a stale answer is ignored.
  useEffect(() => {
    let live = true
    const timer = setTimeout(async () => {
      const r = q.trim().length < 2 ? { ok: true as const, data: [] } : await searchPredictionPeople({ q })
      if (live && r.ok) setResults(r.data)
    }, 250)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [q])

  const reset = () => {
    setQ("")
    setResults([])
    setPerson(null)
    setGrant(String(SUGGESTED_GRANT))
    setNote("")
    setError(null)
  }

  const submit = () => {
    if (!person) return
    startTransition(async () => {
      const result = await addPredictionMemberAction({ userId: person.userId, grant: Number(grant) || 0, note })
      if (!result.ok) return setError(result.error)
      toast.success(`${person.name} can make predictions.`)
      setOpen(false)
      reset()
      router.refresh()
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) reset()
      }}
    >
      <DialogTrigger render={<Button />}>
        <LuPlus data-icon="inline-start" aria-hidden /> Add a member
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a member</DialogTitle>
          <DialogDescription>
            They can make predictions and trade points for rewards. It&apos;s free for them.
          </DialogDescription>
        </DialogHeader>
        {person ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 rounded-md border px-3 py-2">
              <PlayerAvatar name={person.name} photoUrl={person.photoUrl} className="size-8" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{person.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{person.email}</span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setPerson(null)}>
                Change
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="member-grant">Points to start with</Label>
              <Input
                id="member-grant"
                type="number"
                inputMode="numeric"
                min={0}
                value={grant}
                onChange={(e) => setGrant(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="member-note">Note (optional, they see it)</Label>
              <Input id="member-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Label htmlFor="member-search">Find someone</Label>
            <Input
              id="member-search"
              value={q}
              autoFocus
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, handle or email"
            />
            <ul className="flex flex-col">
              {results.map((r) => (
                <li key={r.userId}>
                  <button
                    type="button"
                    onClick={() => setPerson(r)}
                    className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <PlayerAvatar name={r.name} photoUrl={r.photoUrl} className="size-7" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{r.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{r.email}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ErrorLine error={error} />
        <DialogFooter>
          <Button onClick={submit} disabled={!person || pending}>
            {pending ? "Adding" : "Add member"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Gives a member points, or takes some back. */
export function GivePointsButton({ userId, name }: { userId: string; name: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const n = Number(amount)

  const submit = () =>
    startTransition(async () => {
      const result = await grantPointsAction({ userId, amount: n, note })
      if (!result.ok) return setError(result.error)
      toast.success(
        n > 0
          ? `Gave ${name} ${n.toLocaleString()} points.`
          : `Took ${Math.abs(n).toLocaleString()} points from ${name}.`
      )
      setOpen(false)
      setAmount("")
      setNote("")
      setError(null)
      router.refresh()
    })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>Points</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Points for {name}</DialogTitle>
          <DialogDescription>Give points, or take some back with a minus sign (e.g. -100).</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="grant-amount">Points</Label>
          <Input
            id="grant-amount"
            type="number"
            inputMode="numeric"
            value={amount}
            autoFocus
            onChange={(e) => setAmount(e.target.value)}
            className="tabular-nums"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="grant-note">Note (optional, they see it)</Label>
          <Input
            id="grant-note"
            value={note}
            maxLength={200}
            placeholder="Monthly points, a bonus"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <ErrorLine error={error} />
        <DialogFooter>
          <Button onClick={submit} disabled={!Number.isInteger(n) || n === 0 || pending}>
            {pending ? "Saving" : n < 0 ? "Take points" : "Give points"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function RemoveMemberButton({ userId, name }: { userId: string; name: string }) {
  const router = useRouter()
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="sm">
          Remove
        </Button>
      }
      title={`Remove ${name}?`}
      description="They won't be able to predict or trade points for rewards. Their points and picks are kept if you add them back."
      confirmLabel="Remove"
      destructive
      successMessage={`${name} was removed.`}
      onConfirm={async () => {
        const result = await removePredictionMemberAction({ userId })
        if (result.ok) router.refresh()
        return result
      }}
    />
  )
}

/** Adds a reward, or edits one. */
export function RewardDialog({ reward, trigger }: { reward: RewardView | null; trigger: ReactElement }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(reward?.name ?? "")
  const [description, setDescription] = useState(reward?.description ?? "")
  const [cost, setCost] = useState(reward ? String(reward.cost) : "")
  const [stock, setStock] = useState(reward?.stock === null || !reward ? "" : String(reward.stock))
  const [active, setActive] = useState(reward?.active ?? true)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const submit = () =>
    startTransition(async () => {
      const result = await saveRewardAction({
        id: reward?.id ?? null,
        name,
        description,
        cost: Number(cost),
        stock: stock.trim() === "" ? null : Number(stock),
        active,
      })
      if (!result.ok)
        return setError(
          result.fieldErrors ? (Object.values(result.fieldErrors).flat()[0] ?? result.error) : result.error
        )
      toast.success(reward ? "Reward saved." : "Reward added.")
      setOpen(false)
      setError(null)
      if (!reward) {
        setName("")
        setDescription("")
        setCost("")
        setStock("")
      }
      router.refresh()
    })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{reward ? "Edit reward" : "Add a reward"}</DialogTitle>
          <DialogDescription>Members trade points for it, then pick it up from an organizer.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="reward-name">Name</Label>
          <Input
            id="reward-name"
            value={name}
            maxLength={80}
            placeholder="Club shirt, free tournament entry"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="reward-description">Description (optional)</Label>
          <Textarea
            id="reward-description"
            value={description}
            maxLength={300}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="reward-cost">Points</Label>
            <Input
              id="reward-cost"
              type="number"
              inputMode="numeric"
              min={1}
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              className="tabular-nums"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="reward-stock">How many</Label>
            <Input
              id="reward-stock"
              type="number"
              inputMode="numeric"
              min={0}
              value={stock}
              placeholder="No limit"
              onChange={(e) => setStock(e.target.value)}
              className="tabular-nums"
            />
          </div>
        </div>
        <Label className="flex items-center justify-between gap-3 font-normal">
          Members can see it and trade for it
          <Switch checked={active} onCheckedChange={setActive} />
        </Label>
        <ErrorLine error={error} />
        <DialogFooter>
          <Button onClick={submit} disabled={pending || !name.trim() || !(Number(cost) > 0)}>
            {pending ? "Saving" : reward ? "Save reward" : "Add reward"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Marks a requested reward handed over, or cancels it (the points go back). */
export function RedemptionActions({ id, member, reward }: { id: string; member: string; reward: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const decide = (status: "fulfilled" | "canceled") =>
    startTransition(async () => {
      const result = await decideRedemptionAction({ id, status })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(
        status === "fulfilled"
          ? `Marked ${reward} handed over to ${member}.`
          : `Canceled; ${member} has the points back.`
      )
      router.refresh()
    })
  return (
    <div className={cn("flex flex-col items-end gap-1 sm:flex-row sm:justify-end sm:gap-2", pending && "opacity-60")}>
      <Button size="sm" onClick={() => decide("fulfilled")} disabled={pending}>
        Handed over
      </Button>
      <Button size="sm" variant="ghost" onClick={() => decide("canceled")} disabled={pending}>
        Cancel
      </Button>
    </div>
  )
}
