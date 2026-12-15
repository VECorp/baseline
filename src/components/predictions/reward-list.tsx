"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { RewardView } from "@/lib/predictions/view"
import { redeem } from "@/server/actions/prediction-club"

/** Rewards to trade points for. `balance` is null for people who aren't members. */
export function RewardList({ rewards, balance }: { rewards: RewardView[]; balance: number | null }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {rewards.map((reward) => (
        <li key={reward.id}>
          <RewardCard reward={reward} balance={balance} />
        </li>
      ))}
    </ul>
  )
}

function RewardCard({ reward, balance }: { reward: RewardView; balance: number | null }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const soldOut = reward.stock !== null && reward.stock <= 0
  const short = balance !== null && balance < reward.cost
  const reason =
    balance === null
      ? "For members"
      : soldOut
        ? "Out of stock"
        : short
          ? `${(reward.cost - balance).toLocaleString()} more points to go`
          : null

  const submit = () =>
    startTransition(async () => {
      const result = await redeem({ rewardId: reward.id, note })
      if (!result.ok) {
        setError(result.error)
        router.refresh()
        return
      }
      toast.success(`${reward.name} is yours. Pick it up from an organizer.`)
      setOpen(false)
      setNote("")
      setError(null)
      router.refresh()
    })

  return (
    <article className="flex h-full flex-col gap-3 rounded-lg border bg-card p-4 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-medium">{reward.name}</h3>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{reward.cost.toLocaleString()} pts</span>
      </div>
      {reward.description ? <p className="text-sm text-muted-foreground">{reward.description}</p> : null}
      {reward.stock !== null && !soldOut ? (
        <p className="text-xs text-muted-foreground tabular-nums">{reward.stock} left</p>
      ) : null}
      <div className="mt-auto flex flex-col gap-2">
        {open ? (
          <>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-muted-foreground">Anything the organizers should know (optional)</span>
              <Input
                value={note}
                maxLength={200}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Size, colour or which tournament"
                className="h-11"
              />
            </label>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <div className="flex gap-2">
              <Button className="h-11 flex-1" onClick={submit} disabled={pending}>
                {pending ? "Saving" : `Trade ${reward.cost.toLocaleString()} points`}
              </Button>
              <Button variant="ghost" className="h-11" onClick={() => setOpen(false)} disabled={pending}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <Button variant="outline" className="h-11" disabled={Boolean(reason)} onClick={() => setOpen(true)}>
            {reason ?? "Get it"}
          </Button>
        )}
      </div>
    </article>
  )
}
