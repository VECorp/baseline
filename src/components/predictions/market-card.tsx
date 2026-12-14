"use client"

import type { Route } from "next"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { PlayerAvatar } from "@/components/player/player-avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MAX_STAKE_PER_MATCH, MIN_STAKE, crowdChance, multiplierIfAdded } from "@/engine/predictions"
import type { LiveSideView } from "@/lib/live/view"
import type { MarketView } from "@/lib/predictions/view"
import { cn } from "@/lib/utils"
import { predict } from "@/server/actions/predictions"

const QUICK = [25, 50, 100, 250]

const formatX = (x: number) => `${x.toFixed(x >= 10 ? 0 : 1)}x`

/**
 * One match taking predictions: each player with the crowd's chance and what
 * a pick pays now. Tap a player to pick them and choose how many points.
 */
export function MarketCard({
  market,
  balance,
  meta,
  signInHref,
}: {
  market: MarketView
  /** The viewer's points, or null when signed out. */
  balance: number | null
  /** Tournament, round, court and time, already formatted. */
  meta: string
  signInHref: Route
}) {
  const router = useRouter()
  const [picked, setPicked] = useState<0 | 1 | null>(null)
  const [stake, setStake] = useState(50)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const { match, pools, pickers, mine, blocked } = market
  const total = pools[0] + pools[1]
  const chances = crowdChance(pools[0], pools[1])
  const room = Math.max(0, Math.min(MAX_STAKE_PER_MATCH - mine[0] - mine[1], balance ?? 0))
  const canPick = !blocked && room >= MIN_STAKE
  const amount = Math.min(Math.max(stake, MIN_STAKE), room)
  const pickedSide = picked === null ? null : match.sides[picked]

  const submit = () => {
    if (picked === null || !pickedSide) return
    startTransition(async () => {
      const result = await predict({ matchId: match.id, entryId: pickedSide.entryId, stake: amount })
      if (!result.ok) {
        setError(result.error)
        router.refresh()
        return
      }
      setError(null)
      toast.success(`${amount} points on ${pickedSide.name}.`)
      setPicked(null)
      router.refresh()
    })
  }

  return (
    <article className="flex flex-col gap-3 rounded-lg border bg-card p-4 shadow-xs">
      <p className="truncate text-xs text-muted-foreground">{meta}</p>

      <div className="flex flex-col gap-2" role="group" aria-label="Pick the winner">
        {([0, 1] as const).map((i) => (
          <SideButton
            key={i}
            side={match.sides[i]}
            chance={chances[i]}
            pays={total ? multiplierIfAdded(amount, pools[i], total) : null}
            selected={picked === i}
            disabled={!canPick || pending}
            onClick={() => {
              setError(null)
              setPicked(picked === i ? null : i)
            }}
          />
        ))}
      </div>

      {picked !== null && pickedSide ? (
        <div className="flex flex-col gap-3 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Points">
            {QUICK.filter((q) => q <= room).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setStake(q)}
                aria-pressed={amount === q}
                className={cn(
                  "h-11 min-w-14 rounded-full border px-3 text-sm font-medium tabular-nums transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                  amount === q && "border-foreground bg-foreground text-background hover:bg-foreground"
                )}
              >
                {q}
              </button>
            ))}
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="sr-only">Points to put on {pickedSide.name}</span>
              <Input
                type="number"
                inputMode="numeric"
                min={MIN_STAKE}
                max={room}
                step={5}
                value={stake}
                onChange={(e) => setStake(Number(e.target.value) || 0)}
                className="h-11 w-24 tabular-nums"
              />
              pts
            </label>
          </div>
          <p className="text-sm text-muted-foreground">
            {pools[picked === 0 ? 1 : 0] ? (
              <>
                If {pickedSide.name} wins you get about{" "}
                <span className="font-medium text-foreground tabular-nums">
                  {Math.floor(amount * multiplierIfAdded(amount, pools[picked], total))} points
                </span>{" "}
                back. It moves as others pick.
              </>
            ) : (
              <>
                Nobody has backed the other player yet. You win points once someone does, and get yours back if nobody
                does.
              </>
            )}
          </p>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              size="lg"
              className="h-11 flex-1 sm:flex-none"
              onClick={submit}
              disabled={pending || amount < MIN_STAKE}
            >
              {pending ? "Saving" : `Put ${amount} points on ${firstName(pickedSide.name)}`}
            </Button>
            <Button size="lg" variant="ghost" className="h-11" onClick={() => setPicked(null)} disabled={pending}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {total
            ? `${total.toLocaleString()} points from ${pickers} ${pickers === 1 ? "person" : "people"}`
            : "No picks yet"}
        </span>
        {blocked ? (
          balance === null ? (
            <Link href={signInHref} className="font-medium text-foreground underline-offset-4 hover:underline">
              Sign in to predict
            </Link>
          ) : (
            <span>{blocked}</span>
          )
        ) : mine[0] || mine[1] ? (
          <span className="tabular-nums">
            Your pick:{" "}
            {[0, 1]
              .filter((i) => mine[i])
              .map((i) => `${mine[i]} on ${match.sides[i]?.name}`)
              .join(", ")}
          </span>
        ) : room < MIN_STAKE ? (
          <span>Not enough points left for this match.</span>
        ) : null}
      </div>
    </article>
  )
}

function SideButton({
  side,
  chance,
  pays,
  selected,
  disabled,
  onClick,
}: {
  side: LiveSideView | null
  chance: number
  /** What a pick pays now, or null before anyone has picked. */
  pays: number | null
  selected: boolean
  disabled: boolean
  onClick: () => void
}) {
  if (!side) return null
  const member = side.members.length === 1 ? side.members[0] : null
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "relative flex min-h-14 items-center gap-3 overflow-hidden rounded-md border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 enabled:hover:bg-muted/50 disabled:cursor-default",
        selected && "border-primary ring-1 ring-primary"
      )}
    >
      {/* The crowd's chance, as a quiet bar behind the row. */}
      {pays !== null ? (
        <span aria-hidden className="absolute inset-y-0 left-0 bg-primary/8" style={{ width: `${chance}%` }} />
      ) : null}
      <PlayerAvatar
        name={member?.fullName ?? side.name}
        photoUrl={member?.photoUrl ?? null}
        className="relative size-8"
      />
      <span className="relative min-w-0 flex-1">
        <span className="block truncate font-medium">{side.name}</span>
        {pays !== null ? (
          <span className="block text-xs text-muted-foreground tabular-nums">Pays {formatX(pays)}</span>
        ) : null}
      </span>
      <span className="relative text-lg font-semibold tabular-nums">{chance}%</span>
    </button>
  )
}

const firstName = (name: string) => (name.includes(" / ") ? name : name.split(" ")[0])
