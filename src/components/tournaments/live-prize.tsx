"use client"

import { useEffect, useRef, useState } from "react"
import { LuTrophy } from "react-icons/lu"

import { formatMoney } from "@/lib/format"
import type { PrizeSnapshot } from "@/lib/tournaments/prizes"
import { cn } from "@/lib/utils"

const POLL_MS = 15_000
const COUNT_MS = 700

/**
 * The winner's prize as it grows with every entry. While `live`, it checks for
 * new registrations every 15 seconds (only while the tab is visible) and counts
 * up to the new amount.
 */
export function LivePrize({
  slug,
  initial,
  teamSize,
  live,
}: {
  slug: string
  initial: PrizeSnapshot
  teamSize: number
  live: boolean
}) {
  const [snapshot, setSnapshot] = useState(initial)
  const target = snapshot.outlook?.now.entryCents ?? snapshot.poolCents
  const shown = useCountUp(target)
  const grew = useFlashOnIncrease(target)

  useEffect(() => {
    if (!live) return
    let stopped = false
    const check = async () => {
      if (document.visibilityState !== "visible") return
      try {
        const response = await fetch(`/api/tournaments/${encodeURIComponent(slug)}/prize`, { cache: "no-store" })
        if (response.ok && !stopped) setSnapshot((await response.json()) as PrizeSnapshot)
      } catch {
        // Offline for a moment: keep showing the last amount and try again next time.
      }
    }
    const timer = setInterval(check, POLL_MS)
    document.addEventListener("visibilitychange", check)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener("visibilitychange", check)
    }
  }, [live, slug])

  const { outlook } = snapshot
  const isTeams = teamSize > 1
  const label = outlook ? (isTeams ? "Winning team takes" : "Winner takes") : "Prize pool so far"

  return (
    <section aria-labelledby="live-prize-label" className="flex flex-col gap-1">
      <p
        id="live-prize-label"
        className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        <LuTrophy className="size-3.5 text-amber-500" aria-hidden /> {label}
      </p>
      <p
        className={cn(
          "font-sans text-5xl leading-none font-semibold text-brand tabular-nums transition-[text-shadow] duration-700 motion-reduce:transition-none",
          grew && "[text-shadow:0_0_24px_color-mix(in_oklab,var(--brand)_55%,transparent)]"
        )}
        aria-hidden
      >
        {formatMoney(shown)}
      </p>
      {/* Screen readers hear the settled amount, not every step of the count. */}
      <p className="sr-only" aria-live="polite" aria-atomic>
        {formatMoney(target)}
      </p>
      {outlook ? (
        <>
          {isTeams ? <p className="text-sm font-medium">{formatMoney(outlook.now.perPlayerCents)} each</p> : null}
          <p className="text-sm text-muted-foreground">{growthLine(outlook, isTeams, snapshot.poolCents)}</p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Paid from the entry fees collected.</p>
      )}
    </section>
  )
}

/** "Grows with every entry, up to $500", or why it can't grow any more. */
function growthLine(outlook: NonNullable<PrizeSnapshot["outlook"]>, isTeams: boolean, poolCents: number) {
  const max = isTeams ? `${formatMoney(outlook.max.perPlayerCents)} each` : formatMoney(outlook.max.entryCents)
  if (outlook.now.perPlayerCents >= outlook.max.perPlayerCents) {
    return outlook.capped ? `That's the max: ${max}` : "With a full field"
  }
  return poolCents === 0
    ? `Be the first in: it grows with every entry, up to ${max}`
    : `Grows with every entry, up to ${max}`
}

/** Animates a number toward `target` when it changes (instantly for reduced motion). */
function useCountUp(target: number) {
  const [value, setValue] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const start = from.current
    if (start === target) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target
      setValue(target)
      return
    }
    const began = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - began) / COUNT_MS)
      const eased = 1 - (1 - t) ** 3
      // Whole dollars while counting, so the digits don't flicker through cents.
      const next = t < 1 ? Math.round((start + (target - start) * eased) / 100) * 100 : target
      setValue(next)
      from.current = next
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [target])
  return value
}

/** True for a moment after `value` goes up, to highlight the new amount. */
function useFlashOnIncrease(value: number) {
  const [flash, setFlash] = useState(false)
  const previous = useRef(value)
  useEffect(() => {
    const increased = value > previous.current
    previous.current = value
    if (!increased) return
    setFlash(true)
    const timer = setTimeout(() => setFlash(false), 1200)
    return () => clearTimeout(timer)
  }, [value])
  return flash
}
