"use client"

import { useEffect, useRef, useState } from "react"

import type { LiveMatchView } from "@/lib/live/view"
import { cn } from "@/lib/utils"
import { LiveMatchCard, LiveTag } from "./live-scoreboard"

/** How often open scoreboards check for new points (and, with nothing live, for a match starting). */
const POLL_MS = 4000
const IDLE_POLL_MS = 20_000

/**
 * Keeps a list of live matches up to date while the tab is visible. `query` is
 * the /api/live query, e.g. "tournament=<id>".
 */
export function usePolledLive<T>(query: string, initial: T, idle: (data: T) => boolean = () => false): T {
  const [data, setData] = useState(initial)
  const latest = useRef(initial)
  const idleRef = useRef(idle)
  useEffect(() => {
    idleRef.current = idle
  })
  useEffect(() => {
    let stopped = false
    let timer: number | undefined
    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          const response = await fetch(`/api/live?${query}`, { cache: "no-store" })
          if (response.ok && !stopped) {
            latest.current = (await response.json()) as T
            setData(latest.current)
          }
        } catch {
          // Offline for a moment: try again next time.
        }
      }
      if (!stopped) timer = window.setTimeout(tick, idleRef.current(latest.current) ? IDLE_POLL_MS : POLL_MS)
    }
    timer = window.setTimeout(tick, idleRef.current(latest.current) ? IDLE_POLL_MS : POLL_MS)
    const onVisible = () => {
      if (document.visibilityState !== "visible") return
      window.clearTimeout(timer)
      void tick()
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [query])
  return data
}

/** "Live now": the matches being scored, updating on their own. Hidden when nothing is live. */
export function LiveNow({
  query,
  initial,
  showTournament = false,
  title = "Live now",
  className,
}: {
  query: string
  initial: LiveMatchView[]
  showTournament?: boolean
  title?: string
  /** Applied only when something is live (so nothing takes space otherwise). */
  className?: string
}) {
  const matches = usePolledLive(query, initial, isEmpty)
  if (!matches.length) return null
  return (
    <section aria-label={title} className={cn("flex flex-col gap-3", className)}>
      <h2 className="flex items-center gap-3 text-sm font-semibold">
        {title}
        <LiveTag />
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {matches.map((m) => (
          <LiveMatchCard key={m.id} match={m} showTournament={showTournament} />
        ))}
      </div>
    </section>
  )
}

const isEmpty = (matches: LiveMatchView[]) => matches.length === 0
